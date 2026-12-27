import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, Send, Trash2 } from 'lucide-react';
import { SkinPalette } from '../../core/themes';

interface GeminiChatPanelProps {
  skin: SkinPalette;
}

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
}

const MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Flash Lite', note: 'Fastest' },
  { id: 'gemini-helium', label: 'Helium', note: 'Balanced' },
  { id: 'gemini-4-neon', label: 'Neon', note: 'Deep reasoning' },
  { id: 'gemini-4-carbon', label: 'Carbon', note: 'Peak coding' },
] as const;

const ROLE_PRESETS: Array<{ id: string; label: string; instruction: string }> = [
  {
    id: 'coach',
    label: 'Arcade Coach',
    instruction:
      'You are a sharp, concise retro arcade coach for Pixel Serpent by ShadowSpark Labs. Give actionable Classic Wrap and Daily Maze tactics in short, direct replies.',
  },
  {
    id: 'maze',
    label: 'Maze Strategist',
    instruction:
      'You specialize in Hamiltonian paths, wall-safe routing, and risk-reward planning for 2D grid Snake mazes. Keep explanations crisp and practical.',
  },
  {
    id: 'architect',
    label: 'Systems Architect',
    instruction:
      'You are a pragmatic frontend and game-systems engineer advising on deterministic RNG, fixed-timestep loops, and offline-first web apps.',
  },
];

export const GeminiChatPanel: React.FC<GeminiChatPanelProps> = ({ skin }) => {
  const [model, setModel] = useState<(typeof MODELS)[number]['id']>('gemini-helium');
  const [roleId, setRoleId] = useState<string>('coach');
  const [systemInstruction, setSystemInstruction] = useState(ROLE_PRESETS[0].instruction);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, streaming]);

  const handleSelectRole = (id: string) => {
    setRoleId(id);
    const preset = ROLE_PRESETS.find((r) => r.id === id);
    if (preset) setSystemInstruction(preset.instruction);
  };

  const sendMessage = async () => {
    const trimmed = draft.trim();
    if (!trimmed || streaming) return;

    setError(null);
    const userMsg: ChatMessage = { id: Date.now(), role: 'user', text: trimmed };
    const assistantId = Date.now() + 1;
    const historyForRequest = [...messages, userMsg].map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg, { id: assistantId, role: 'assistant', text: '' }]);
    setDraft('');
    setStreaming(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          systemInstruction: systemInstruction.trim(),
          messages: historyForRequest,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        setError(data?.error || `Request failed with HTTP ${res.status}.`);
        return;
      }

      if (!res.body) {
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        setError('Streaming body unavailable.');
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const clean = line.trim();
          if (!clean.startsWith('data:')) continue;
          const payload = clean.slice(5).trim();
          if (!payload) continue;
          try {
            const event = JSON.parse(payload) as {
              type?: 'delta' | 'done' | 'error';
              text?: string;
              error?: string;
            };
            if (event.type === 'delta' && event.text) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, text: m.text + event.text } : m,
                ),
              );
            } else if (event.type === 'error' && event.error) {
              setError(event.error);
              setMessages((prev) =>
                prev.filter((m) => !(m.id === assistantId && m.text.length === 0)),
              );
            }
          } catch {
            // ignore incomplete SSE line
          }
        }
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      setError(err instanceof Error ? err.message : 'Network error calling /api/chat.');
    } finally {
      setStreaming(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Model & role controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-mono" style={{ color: skin.inkMuted }}>
            Model
          </span>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value as (typeof MODELS)[number]['id'])}
            className="min-h-[38px] px-3 rounded-xl border text-xs font-mono"
            style={{
              borderColor: skin.border,
              backgroundColor: skin.surfaceElevated,
              color: skin.ink,
            }}
          >
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} · {m.note} ({m.id})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-mono" style={{ color: skin.inkMuted }}>
            Role Preset
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {ROLE_PRESETS.map((preset) => {
              const active = roleId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectRole(preset.id)}
                  className="min-h-[38px] px-2.5 rounded-xl border text-[11px] font-mono font-semibold whitespace-nowrap"
                  style={{
                    borderColor: active ? skin.accent : skin.border,
                    backgroundColor: active ? skin.accent : skin.surfaceElevated,
                    color: active ? skin.accentInk : skin.ink,
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-[11px] font-mono" style={{ color: skin.inkMuted }}>
        <span>System Instruction</span>
        <input
          type="text"
          value={systemInstruction}
          onChange={(e) => {
            setRoleId('custom');
            setSystemInstruction(e.target.value);
          }}
          className="min-h-[36px] px-3 rounded-xl border text-xs font-mono"
          style={{
            borderColor: skin.hairline,
            backgroundColor: skin.boardBg,
            color: skin.ink,
          }}
        />
      </label>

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

      {/* Scrollable thread */}
      <div
        className="rounded-xl border p-3 h-[260px] overflow-y-auto flex flex-col gap-2.5"
        style={{ borderColor: skin.hairline, backgroundColor: skin.boardBg }}
      >
        {messages.length === 0 ? (
          <div className="m-auto text-center text-xs font-mono max-w-sm" style={{ color: skin.textMuted }}>
            Ask for Classic Wrap routing strategies, Daily Maze tips, or deterministic loop architecture.
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`max-w-[88%] rounded-xl px-3 py-2 text-xs font-mono leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user' ? 'self-end' : 'self-start border'
              }`}
              style={
                msg.role === 'user'
                  ? { backgroundColor: skin.accent, color: skin.accentInk }
                  : {
                      backgroundColor: skin.surfaceElevated,
                      borderColor: skin.hairline,
                      color: skin.ink,
                    }
              }
            >
              {msg.text || (streaming ? '...' : '')}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="flex items-end gap-2">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={2}
          placeholder="Message Gemini... (Enter to send, Shift+Enter for newline)"
          className="flex-1 rounded-xl border px-3 py-2 text-xs font-mono resize-none focus:outline-none"
          style={{
            borderColor: skin.border,
            backgroundColor: skin.boardBg,
            color: skin.ink,
          }}
        />
        <button
          type="button"
          onClick={() => {
            setMessages([]);
            setError(null);
          }}
          disabled={messages.length === 0 || streaming}
          aria-label="Clear chat history"
          title="Clear history"
          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border disabled:opacity-40"
          style={{
            borderColor: skin.border,
            backgroundColor: skin.surfaceElevated,
            color: skin.inkMuted,
          }}
        >
          <Trash2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => void sendMessage()}
          disabled={streaming || !draft.trim()}
          aria-label="Send message"
          className="min-h-[42px] px-4 rounded-xl text-xs font-mono font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
          style={{ backgroundColor: skin.accent, color: skin.accentInk }}
        >
          {streaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Send
        </button>
      </div>
    </div>
  );
};
