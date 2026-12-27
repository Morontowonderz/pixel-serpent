import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Languages, Mic, MicOff, Square, Volume2 } from 'lucide-react';
import { SkinPalette } from '../../core/themes';

interface LiveTranslatePanelProps {
  skin: SkinPalette;
}

const LANGUAGES = [
  { code: 'es', label: 'Spanish (es)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'ja', label: 'Japanese (ja)' },
  { code: 'de', label: 'German (de)' },
  { code: 'pt', label: 'Portuguese (pt)' },
  { code: 'ko', label: 'Korean (ko)' },
  { code: 'hi', label: 'Hindi (hi)' },
  { code: 'ar', label: 'Arabic (ar)' },
  { code: 'zh', label: 'Chinese (zh)' },
  { code: 'it', label: 'Italian (it)' },
];

const VOICES = [
  { value: 'mirror', label: 'Mirror Speaker (Default)' },
  { value: 'Kore', label: 'Kore' },
  { value: 'Zephyr', label: 'Zephyr' },
  { value: 'Puck', label: 'Puck' },
  { value: 'Charon', label: 'Charon' },
  { value: 'Fenrir', label: 'Fenrir' },
];

function floatToInt16Base64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export const LiveTranslatePanel: React.FC<LiveTranslatePanelProps> = ({ skin }) => {
  const [targetLang, setTargetLang] = useState('es');
  const [voice, setVoice] = useState('mirror');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const stopSession = useCallback(() => {
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;

    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;

    inputCtxRef.current?.close().catch(() => {});
    inputCtxRef.current = null;

    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();

    outputCtxRef.current?.close().catch(() => {});
    outputCtxRef.current = null;
    nextStartTimeRef.current = 0;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setStatus('idle');
  }, []);

  useEffect(() => {
    return () => stopSession();
  }, [stopSession]);

  const scheduleAudioChunk = useCallback((base64Pcm: string) => {
    const outCtx = outputCtxRef.current;
    if (!outCtx) return;
    const samples = base64PcmToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const audioBuffer = outCtx.createBuffer(1, samples.length, 24000);
    audioBuffer.getChannelData(0).set(samples);

    const src = outCtx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(outCtx.destination);

    const now = outCtx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    src.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(src);
    src.onended = () => {
      activeSourcesRef.current.delete(src);
    };
  }, []);

  const startSession = async () => {
    stopSession();
    setError(null);
    setInputTranscript('');
    setOutputTranscript('');
    setStatus('connecting');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      setStatus('idle');
      setError(
        err instanceof Error
          ? `Microphone permission denied: ${err.message}`
          : 'Unable to access microphone.',
      );
      return;
    }

    micStreamRef.current = stream;

    const outCtx = new AudioContext({ sampleRate: 24000 });
    outputCtxRef.current = outCtx;
    nextStartTimeRef.current = outCtx.currentTime;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/translate?lang=${encodeURIComponent(
      targetLang,
    )}&voice=${encodeURIComponent(voice)}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          type?: string;
          text?: string;
          data?: string;
          error?: string;
        };
        if (msg.type === 'ready') {
          setStatus('live');
          const inCtx = new AudioContext({ sampleRate: 16000 });
          inputCtxRef.current = inCtx;
          const source = inCtx.createMediaStreamSource(stream);
          const processor = inCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (audioEvent) => {
            const socket = wsRef.current;
            if (!socket || socket.readyState !== WebSocket.OPEN) return;
            const channel = audioEvent.inputBuffer.getChannelData(0);
            const encoded = floatToInt16Base64(channel);
            socket.send(JSON.stringify({ audio: encoded }));
          };

          source.connect(processor);
          processor.connect(inCtx.destination);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          setInputTranscript((prev) => `${prev}${prev ? ' ' : ''}${msg.text}`);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          setOutputTranscript((prev) => `${prev}${prev ? ' ' : ''}${msg.text}`);
        } else if (msg.type === 'audio' && msg.data) {
          scheduleAudioChunk(msg.data);
        } else if (msg.type === 'interrupted') {
          for (const s of activeSourcesRef.current) {
            try {
              s.stop();
            } catch {
              // ignore
            }
          }
          activeSourcesRef.current.clear();
          if (outputCtxRef.current) {
            nextStartTimeRef.current = outputCtxRef.current.currentTime;
          }
        } else if (msg.type === 'error' && msg.error) {
          setError(msg.error);
          stopSession();
        } else if (msg.type === 'closed') {
          stopSession();
        }
      } catch {
        // ignore malformed payload
      }
    };

    ws.onerror = () => {
      setError('WebSocket connection to /ws/translate failed.');
      stopSession();
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        stopSession();
      }
    };
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3
          className="text-sm font-bold uppercase tracking-[0.06em]"
          style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
        >
          Live Speech Translation
        </h3>
        <p className="mt-1 text-xs font-mono" style={{ color: skin.inkMuted }}>
          Real-time 16kHz in / 24kHz out PCM voice bridge via <span style={{ color: skin.accent }}>gemini-4-live-translate</span>.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[11px] font-mono" style={{ color: skin.inkMuted }}>
          <span>Target Language</span>
          <select
            value={targetLang}
            disabled={status !== 'idle'}
            onChange={(e) => setTargetLang(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl border text-xs font-mono"
            style={{
              borderColor: skin.border,
              backgroundColor: skin.surfaceElevated,
              color: skin.ink,
            }}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] font-mono" style={{ color: skin.inkMuted }}>
          <span>Output Voice</span>
          <select
            value={voice}
            disabled={status !== 'idle'}
            onChange={(e) => setVoice(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl border text-xs font-mono"
            style={{
              borderColor: skin.border,
              backgroundColor: skin.surfaceElevated,
              color: skin.ink,
            }}
          >
            {VOICES.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </label>

        {status === 'idle' ? (
          <button
            type="button"
            onClick={startSession}
            className="min-h-[40px] px-4 rounded-xl text-xs font-mono font-bold uppercase tracking-[0.04em] inline-flex items-center gap-2"
            style={{ backgroundColor: skin.accent, color: skin.accentInk }}
          >
            <Mic className="w-4 h-4" />
            Start Live Mic
          </button>
        ) : (
          <button
            type="button"
            onClick={stopSession}
            className="min-h-[40px] px-4 rounded-xl border text-xs font-mono font-bold uppercase tracking-[0.04em] inline-flex items-center gap-2"
            style={{
              borderColor: skin.danger,
              backgroundColor: skin.surfaceElevated,
              color: skin.danger,
            }}
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            {status === 'connecting' ? 'Connecting...' : 'Stop Session'}
          </button>
        )}

        <div className="ml-auto inline-flex items-center gap-1.5 text-xs font-mono" style={{ color: status === 'live' ? skin.accent : skin.inkMuted }}>
          {status === 'live' ? <Volume2 className="w-4 h-4 animate-pulse" /> : <MicOff className="w-4 h-4" />}
          <span>{status === 'live' ? 'Streaming live' : status === 'connecting' ? 'Opening bridge' : 'Mic idle'}</span>
        </div>
      </div>

      {error && (
        <div
          className="rounded-xl border p-3 text-xs font-mono flex items-start gap-2"
          style={{
            borderColor: skin.danger,
            backgroundColor: skin.surfaceElevated,
            color: skin.ink,
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: skin.danger }} />
          <div className="break-words">{error}</div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div
          className="rounded-xl border p-3.5 min-h-[160px] flex flex-col gap-2"
          style={{ borderColor: skin.hairline, backgroundColor: skin.boardBg }}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.08em]" style={{ color: skin.inkMuted }}>
            <Mic className="w-3.5 h-3.5" />
            <span>You Said</span>
          </div>
          <p className="text-xs font-mono leading-relaxed whitespace-pre-wrap" style={{ color: inputTranscript ? skin.ink : skin.textMuted }}>
            {inputTranscript || 'Transcript appears here while speaking.'}
          </p>
        </div>

        <div
          className="rounded-xl border p-3.5 min-h-[160px] flex flex-col gap-2"
          style={{ borderColor: skin.hairline, backgroundColor: skin.boardBg }}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.08em]" style={{ color: skin.accent }}>
            <Languages className="w-3.5 h-3.5" />
            <span>Translated ({targetLang.toUpperCase()})</span>
          </div>
          <p className="text-xs font-mono leading-relaxed whitespace-pre-wrap" style={{ color: outputTranscript ? skin.ink : skin.textMuted }}>
            {outputTranscript || 'Spoken translation plays automatically and streams here.'}
          </p>
        </div>
      </div>
    </div>
  );
};
