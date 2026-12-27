import 'dotenv/config';
import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const USER_AGENT_HEADERS = { 'User-Agent': 'aistudio-build' };

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-helium',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

const ALLOWED_TRANSLATE_VOICES = new Set([
  'Kore',
  'Zephyr',
  'Puck',
  'Charon',
  'Fenrir',
]);

function requireApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key.trim() === '') {
    const err = new Error('GEMINI_API_KEY is not configured. Select an API key in Settings > Secrets.');
    (err as Error & { status?: number }).status = 503;
    throw err;
  }
  return key;
}

function getAiClients() {
  const apiKey = requireApiKey();
  return {
    ai: new GoogleGenAI({
      apiKey,
      httpOptions: { headers: USER_AGENT_HEADERS },
    }),
    decisionsAi: new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: USER_AGENT_HEADERS },
    }),
    imageBetaAi: new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 300_000,
        headers: USER_AGENT_HEADERS,
      },
    }),
    liveAi: new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: USER_AGENT_HEADERS },
    }),
  };
}

let cachedLiveAi: GoogleGenAI | null = null;
let cachedLiveKey = '';
function getLiveAiClient(): GoogleGenAI {
  const apiKey = requireApiKey();
  if (!cachedLiveAi || cachedLiveKey !== apiKey) {
    cachedLiveKey = apiKey;
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: USER_AGENT_HEADERS },
    });
  }
  return cachedLiveAi;
}

function extractApiError(err: unknown): { status: number; message: string; code?: string } {
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    code?: string | number;
    message?: string;
    error?: { code?: number; status?: string; message?: string };
  };
  const rawStatus =
    typeof anyErr?.status === 'number'
      ? anyErr.status
      : typeof anyErr?.statusCode === 'number'
        ? anyErr.statusCode
        : typeof anyErr?.error?.code === 'number'
          ? anyErr.error.code
          : 500;
  const status = rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
  let message =
    anyErr?.error?.message ||
    anyErr?.message ||
    'Unexpected upstream Gemini API error.';
  if (status === 429) {
    message = `${message} (Free-tier quota reached or paid-only model requested. You can attach a billing-enabled key in Settings > Secrets.)`;
  } else if (status === 403) {
    message = `${message} (Check your API key permissions in Settings > Secrets.)`;
  }
  return {
    status,
    message,
    code: typeof anyErr?.error?.status === 'string' ? anyErr.error.status : undefined,
  };
}

const app = express();
app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    hasApiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
  });
});

// 1. Gemini Decision 2 — Calibrated yes/no (noul), choice, and rubric score
app.post('/api/decisions', async (req: Request, res: Response) => {
  try {
    const body = req.body as { inputText?: unknown; contextJson?: unknown };
    const inputText = typeof body?.inputText === 'string' ? body.inputText.trim() : '';
    if (!inputText) {
      res.status(400).json({ error: 'Provide text or run summary to evaluate.' });
      return;
    }
    if (inputText.length > 20_000) {
      res.status(400).json({ error: 'Input text exceeds 20,000 character limit.' });
      return;
    }

    const { decisionsAi } = getAiClients();
    const inputBlocks: Array<{ type: 'text'; text: string }> = [];
    if (body?.contextJson && typeof body.contextJson === 'object') {
      inputBlocks.push({
        type: 'text',
        text: `RUN_CONTEXT=${JSON.stringify(body.contextJson)}\n`,
      });
    }
    inputBlocks.push({
      type: 'text',
      text: inputText,
    });

    const masteryCriteria = [
      'Entry level: casual start, minimal score or unclear strategy.',
      'Developing: basic survival or moderate score with partial planning.',
      'Strong play: disciplined routing, bonus targeting, or clear diagnostic insight.',
      'Peak mastery: high unmultiplied efficiency, deep pattern insight, or reproducible edge case.',
    ];

    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-2',
      input: inputBlocks,
      questions: {
        replay_worthy: {
          type: 'noul',
          instructions:
            'Is this Pixel Serpent run note or feedback actionable, fair, and worth highlighting on the community board or engineering backlog?',
          criteria: {
            true_description: 'Concrete run achievement, genuine tactic, or clear reproducible feedback.',
            false_description: 'Spam, empty remark, or off-topic noise.',
          },
        },
        category: {
          type: 'choice',
          instructions: 'Which category best describes the submitted note?',
          criteria: {
            strategy: 'Tactical advice, routing patterns, or scoring optimizations.',
            reflexes: 'High-speed play, streak climbing, or close-call survival.',
            maze_routing: 'Daily Maze layouts, wall phasing, or seed navigation.',
            bug_report: 'Unexpected gameplay behavior, visual defect, or crash report.',
            other: 'General feedback outside the specific categories above.',
          },
        },
        mastery_score: {
          type: 'score',
          instructions: 'How strong is the tactical mastery or signal clarity demonstrated here?',
          criteria: masteryCriteria,
        },
      },
    });

    const answers = result.answers;
    if (!answers) {
      res.status(400).json({
        error: 'Decisions API returned no answers (input may have been blocked by safety filters).',
        promptFeedback: result.prompt_feedback ?? null,
      });
      return;
    }

    const replayAnswer = answers.replay_worthy;
    const categoryAnswer = answers.category;
    const scoreAnswer = answers.mastery_score;

    res.json({
      model: 'gemini-decision-2',
      usage: result.usage ?? null,
      replayWorthy:
        replayAnswer?.type === 'noul'
          ? { noul: replayAnswer.noul, confidence: replayAnswer.confidence }
          : null,
      category:
        categoryAnswer?.type === 'choice'
          ? {
              choice: categoryAnswer.choice,
              confidence: categoryAnswer.confidence,
              probabilities: categoryAnswer.probabilities,
            }
          : null,
      masteryScore:
        scoreAnswer?.type === 'score'
          ? {
              score: scoreAnswer.score,
              normalized: scoreAnswer.score / (masteryCriteria.length - 1),
              confidence: scoreAnswer.confidence,
              probabilities: scoreAnswer.probabilities,
              legend: scoreAnswer.legend,
            }
          : null,
    });
  } catch (err) {
    const info = extractApiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// 2. Nano Banana 3 — Editable Layered SVG Generation (v1beta svg_layering)
app.post('/api/svg-layers', async (req: Request, res: Response) => {
  try {
    const body = req.body as { prompt?: unknown; aspectRatio?: unknown };
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'Enter a prompt to generate layered SVG graphics.' });
      return;
    }
    if (prompt.length > 2_000) {
      res.status(400).json({ error: 'Prompt exceeds 2,000 character limit.' });
      return;
    }

    const allowedRatios = new Set(['1:1', '16:9', '4:3', '3:2', '9:16']);
    const aspectRatio =
      typeof body?.aspectRatio === 'string' && allowedRatios.has(body.aspectRatio)
        ? body.aspectRatio
        : '1:1';

    const { imageBetaAi } = getAiClients();
    const interaction = await imageBetaAi.interactions.create({
      model: 'gemini-nano-banana-3',
      input: prompt,
      generation_config: {
        image_config: { task: 'svg_layering' },
        thinking_level: 'medium',
      },
      response_format: {
        type: 'image',
        aspect_ratio: aspectRatio,
      },
      store: false,
    });

    let svgText = '';
    let previewDataUrl: string | null = null;
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'image' && block.data) {
            if (block.mime_type === 'image/svg+xml') {
              svgText = Buffer.from(block.data, 'base64').toString('utf-8');
            } else if (!previewDataUrl) {
              previewDataUrl = `data:${block.mime_type || 'image/png'};base64,${block.data}`;
            }
          }
        }
      }
    }

    if (!svgText && interaction.output_image?.data) {
      if (interaction.output_image.mime_type === 'image/svg+xml') {
        svgText = Buffer.from(interaction.output_image.data, 'base64').toString('utf-8');
      } else {
        previewDataUrl = `data:${interaction.output_image.mime_type || 'image/png'};base64,${interaction.output_image.data}`;
      }
    }

    if (!svgText && !previewDataUrl) {
      res.status(502).json({
        error: `No SVG or image output returned (status: ${interaction.status ?? 'unknown'}).`,
      });
      return;
    }

    res.json({
      model: 'gemini-nano-banana-3',
      svg: svgText || null,
      previewDataUrl,
    });
  } catch (err) {
    const info = extractApiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// 3. Multi-Turn Streaming Gemini Chatbot (Interactions API SSE)
app.post('/api/chat', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      model?: unknown;
      systemInstruction?: unknown;
      messages?: unknown;
    };

    const model =
      typeof body?.model === 'string' && ALLOWED_CHAT_MODELS.has(body.model)
        ? body.model
        : 'gemini-helium';

    const systemInstruction =
      typeof body?.systemInstruction === 'string' && body.systemInstruction.trim()
        ? body.systemInstruction.trim().slice(0, 4_000)
        : 'You are a sharp, concise retro arcade coach and systems assistant for Pixel Serpent by ShadowSpark Labs.';

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    const sanitizedInput: Array<{
      type: 'user_input' | 'model_output';
      content: Array<{ type: 'text'; text: string }>;
    }> = [];

    for (const msg of body.messages.slice(-24)) {
      if (!msg || typeof msg !== 'object') continue;
      const m = msg as { role?: unknown; text?: unknown };
      if (typeof m.text !== 'string' || !m.text.trim()) continue;
      const text = m.text.trim().slice(0, 12_000);
      if (m.role === 'user') {
        sanitizedInput.push({ type: 'user_input', content: [{ type: 'text', text }] });
      } else if (m.role === 'assistant') {
        sanitizedInput.push({ type: 'model_output', content: [{ type: 'text', text }] });
      }
    }

    if (sanitizedInput.length === 0) {
      res.status(400).json({ error: 'At least one non-empty message is required.' });
      return;
    }

    const { ai } = getAiClients();
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const stream = await ai.interactions.create({
      model,
      input: sanitizedInput,
      system_instruction: systemInstruction,
      stream: true,
      store: false,
    });

    for await (const event of stream) {
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        res.write(`data: ${JSON.stringify({ type: 'delta', text: event.delta.text })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
    res.end();
  } catch (err) {
    const info = extractApiError(err);
    if (!res.headersSent) {
      res.status(info.status).json({ error: info.message, code: info.code });
    } else {
      res.write(`data: ${JSON.stringify({ type: 'error', error: info.message })}\n\n`);
      res.end();
    }
  }
});

const server = http.createServer(app);

// 4. WebSocket bridge for Live Speech-to-Speech Translation (gemini-4-live-translate)
const wss = new WebSocketServer({ server, path: '/ws/translate' });

wss.on('connection', async (clientWs: WebSocket, req) => {
  const url = new URL(req.url || '/ws/translate', `http://${req.headers.host || 'localhost'}`);
  const targetLang = (url.searchParams.get('lang') || 'es').slice(0, 16);
  const voiceParam = url.searchParams.get('voice') || '';
  const usePresetVoice = ALLOWED_TRANSLATE_VOICES.has(voiceParam);

  let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
  let closed = false;

  const safeSend = (payload: Record<string, unknown>) => {
    if (!closed && clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  try {
    const liveAi = getLiveAiClient();
    const config: Parameters<GoogleGenAI['live']['connect']>[0]['config'] = {
      responseModalities: [Modality.AUDIO],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      translationConfig: {
        targetLanguageCode: targetLang,
        echoTargetLanguage: false,
      },
      ...(usePresetVoice
        ? {
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceParam } },
            },
          }
        : {}),
    };

    session = await liveAi.live.connect({
      model: 'gemini-4-live-translate',
      config,
      callbacks: {
        onopen: () => {
          safeSend({ type: 'ready', lang: targetLang, voice: usePresetVoice ? voiceParam : 'mirror' });
        },
        onmessage: (message: LiveServerMessage) => {
          const content = message.serverContent;
          if (content?.inputTranscription?.text) {
            safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
          }
          if (content?.outputTranscription?.text) {
            safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
          }
          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              safeSend({ type: 'audio', data: part.inlineData.data });
            }
          }
          if (content?.interrupted) {
            safeSend({ type: 'interrupted' });
          }
        },
        onerror: (ev: { message?: string }) => {
          safeSend({ type: 'error', error: ev?.message || 'Live translation error.' });
        },
        onclose: () => {
          if (!closed) {
            closed = true;
            safeSend({ type: 'closed' });
            clientWs.close();
          }
        },
      },
    });
  } catch (err) {
    const info = extractApiError(err);
    safeSend({ type: 'error', error: info.message });
    clientWs.close();
    return;
  }

  clientWs.on('message', (raw) => {
    if (!session || closed) return;
    try {
      const msg = JSON.parse(raw.toString()) as { audio?: string };
      if (typeof msg.audio === 'string' && msg.audio.length > 0) {
        session.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      }
    } catch {
      // Ignore malformed frame
    }
  });

  clientWs.on('close', () => {
    closed = true;
    try {
      session?.close();
    } catch {
      // Ignore close error
    }
    session = null;
  });
});

async function bootstrap() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Pixel Serpent full-stack server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
