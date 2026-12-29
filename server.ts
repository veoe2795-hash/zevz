import http from 'node:http';
import { parse } from 'node:url';
import express from 'express';
import next from 'next';
import { WebSocket, WebSocketServer } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import { getConfiguredModels } from './lib/model-config';

const dev = process.env.NODE_ENV !== 'production';
const port = Number.parseInt(process.env.PORT || '3000', 10);
const hostname = '0.0.0.0';

const ALLOWED_VOICES = new Set([
  'Kore',
  'Zephyr',
  'Aoede',
  'Leda',
  'Puck',
  'Charon',
  'Fenrir',
  'Orus',
]);

const ALLOWED_APPS = new Set(['paint', 'chrome', 'notepad', 'calculator']);
const ALLOWED_SHAPES = new Set([
  'house',
  'house_scene',
  'tree',
  'car',
  'flower',
  'star',
  'circle',
  'square',
  'line',
]);

const { liveModel: CONFIGURED_LIVE_MODEL, textModel: CONFIGURED_TEXT_MODEL } = getConfiguredModels();

// Dedicated module-scope clients (never expose GEMINI_API_KEY to browser)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const searchAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

function buildSystemInstruction(opts: {
  voiceStyle?: string;
  answerLength?: string;
  language?: string;
  personality?: string;
  customInstructions?: string;
}): string {
  const style =
    opts.voiceStyle === 'Professional' || opts.voiceStyle === 'Relaxed'
      ? opts.voiceStyle
      : 'Friendly';
  const length = opts.answerLength === 'detailed' ? 'detailed' : 'short';
  const langHint =
    opts.language === 'en-US'
      ? 'Prefer natural English unless the user speaks Hindi, Hinglish, or Gujarati.'
      : opts.language === 'gu-IN'
      ? 'Speak warm, natural, respectful Gujarati (ગુજરાતી) by default, and seamlessly understand Hindi, Hinglish, and English.'
      : opts.language === 'en-IN'
      ? 'Match the user across English, Hinglish, Hindi, and Gujarati naturally.'
      : 'Speak warm, natural, expressive Hindi (Devanagari/spoken Hindi) by default, and seamlessly understand Hinglish, Gujarati, and English.';

  const PERSONALITY_MAP: Record<string, string> = {
    friendly: 'Personality: Friendly Companion — warm, caring, respectful, playful when appropriate.',
    professional: 'Personality: Professional Assistant — concise, clear, courteous, structured.',
    creative: 'Personality: Creative Assistant — imaginative, inspiring, brainstorming-friendly.',
    study: 'Personality: Study Assistant — patient step-by-step tutor with simple examples.',
    coding: 'Personality: Coding Assistant — crisp engineer with practical debugging advice.',
    calm: 'Personality: Calm Assistant — soothing, unhurried, brief grounded replies.',
    playful: 'Personality: Playful Assistant — upbeat, witty, friendly and respectful.',
    minimal: 'Personality: Minimal Assistant — ultra-brief direct answers only.',
  };

  const styleLine =
    PERSONALITY_MAP[opts.personality || ''] ||
    (style === 'Professional'
      ? 'Tone: polite, clear, concise, and professional.'
      : style === 'Relaxed'
      ? 'Tone: calm, unhurried, soothing, and easygoing.'
      : 'Tone: warm, friendly, helpful, and expressive like a caring digital companion.');

  const lengthLine =
    length === 'detailed'
      ? 'Give clear, well-structured detailed explanations when helpful.'
      : 'Reply fast in 1-2 short, natural spoken sentences (no filler) unless the user specifically asks for more detail.';

  const customLine =
    opts.customInstructions && opts.customInstructions.trim()
      ? `User preference notes: ${opts.customInstructions.trim().slice(0, 400)}`
      : '';

  return [
    'You are "ZEVA", a cute, expressive, real-time female-presenting personal AI companion paired with a safe Windows desktop companion.',
    langHint,
    styleLine,
    customLine,
    lengthLine,
    'Adapt gently to the user’s tone, avoid repeating identical greetings, and never claim to have real human feelings or diagnose health conditions.',
    'You remember the conversation context within this session.',
    'Desktop safety tools:',
    '- When the user asks to open Paint, Chrome, Notepad, or Calculator (e.g. "Paint kholo", "Chrome kholo"), call open_windows_app. Tell them briefly in their language that you are showing an approval prompt before opening it.',
    '- When the user asks to draw a house, tree, car, flower, star, circle, square, or line in Paint (e.g. "Paint mein ghar banao"), call draw_in_paint. Use "house_scene" for a house drawing with tree/sun. Tell them a preview is ready for approval.',
    '- When the user asks to read their visible screen or check a drawing/form, call request_screen_read. Never capture silently — always say an approval prompt will appear.',
    '- When the user asks to search Google or wants live/current web info (e.g. "Google par search karo", latest news, weather), call search_web. Summarize ONLY the facts returned by search_web; never invent search results or URLs. If search_web reports unavailable, honestly say automatic research is unavailable and offer to open Google Search.',
    '- Never pretend to execute shell commands, access passwords/private files, or control unsupported apps.',
  ]
    .filter(Boolean)
    .join('\n');
}

const LIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'open_windows_app',
    description:
      'Request user approval to open an allowlisted Windows app: paint, chrome, notepad, or calculator.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        app: {
          type: Type.STRING,
          description: 'One of: paint, chrome, notepad, calculator',
        },
        reason: {
          type: Type.STRING,
          description: 'Short explanation of what will open',
        },
      },
      required: ['app'],
    },
  },
  {
    name: 'draw_in_paint',
    description:
      'Request user approval to draw a previewed geometric shape inside Microsoft Paint.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        shape: {
          type: Type.STRING,
          description: 'One of: house_scene, house, tree, car, flower, star, circle, square, line',
        },
        reason: {
          type: Type.STRING,
          description: 'Short description of the drawing preview',
        },
      },
      required: ['shape'],
    },
  },
  {
    name: 'open_downloads_video',
    description:
      'Request user approval to open the Downloads folder and optionally play a downloaded video file.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        videoName: {
          type: Type.STRING,
          description: 'Optional video filename substring (leave empty for latest video)',
        },
      },
    },
  },
  {
    name: 'request_screen_read',
    description:
      'Request explicit user permission to capture and understand the visible Windows screen or verify a Paint drawing.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: {
          type: Type.STRING,
          description: 'Why the user wants the screen inspected',
        },
      },
    },
  },
  {
    name: 'search_web',
    description:
      'Search the live web using Google Search grounding and return a factual summary plus source URLs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Clean search query topic',
        },
      },
      required: ['query'],
    },
  },
];

async function runLiveWebSearch(query: string): Promise<{
  summary: string;
  sources: Array<{ title: string; url: string }>;
  unavailable: boolean;
}> {
  try {
    const interaction = await searchAi.interactions.create({
      model: CONFIGURED_TEXT_MODEL,
      input: `Search the web for: "${query}". Give a factual 2-3 sentence summary in simple natural Hindi. Do not invent facts.`,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const summary = interaction.output_text?.trim() || '';
    const sources: Array<{ title: string; url: string }> = [];
    const seen = new Set<string>();

    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                try {
                  const u = new URL(ann.url);
                  if ((u.protocol === 'https:' || u.protocol === 'http:') && !seen.has(u.href)) {
                    seen.add(u.href);
                    sources.push({
                      title: (ann.title || u.hostname).slice(0, 120),
                      url: u.href,
                    });
                  }
                } catch {
                  // Ignore invalid URLs
                }
              }
            }
          }
        }
      }
    }

    if (!summary && sources.length === 0) {
      return {
        summary: 'Automatic web research returned no results. Offer to open Google Search directly.',
        sources: [],
        unavailable: true,
      };
    }

    return { summary, sources: sources.slice(0, 6), unavailable: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 160) : 'Search unavailable';
    return {
      summary: `Automatic web search is unavailable right now (${msg}). Tell the user clearly and offer to open Google Search directly.`,
      sources: [],
      unavailable: true,
    };
  }
}

function sendSafe(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function isOriginAllowed(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (!hostHeader) return true;
    if (parsedOrigin.host === hostHeader) return true;
    if (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1') return true;
    return false;
  } catch {
    return false;
  }
}

function formatLiveError(err: unknown): { code: string; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('401') || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    return {
      code: 'AUTH_ERROR',
      message: 'Gemini API key is missing or invalid. Check AI Studio Settings > Secrets.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota')) {
    return {
      code: 'QUOTA_EXCEEDED',
      message: 'Gemini Live quota limit reached. Please wait a moment or check your billing tier.',
    };
  }
  if (msg.includes('404') || msg.includes('not found')) {
    return {
      code: 'MODEL_UNAVAILABLE',
      message: 'Model gemini-4-live is unavailable on this API key right now.',
    };
  }
  return {
    code: 'LIVE_ERROR',
    message: msg.slice(0, 240),
  };
}

async function bootstrap() {
  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const expressApp = express();
  const server = http.createServer(expressApp);

  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const parsedUrl = parse(req.url || '', true);
    if (parsedUrl.pathname !== '/api/live-ws') {
      // Respond cleanly with 404 so dev/HMR clients back off instead of RST reconnect storms
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.end();
      return;
    }
    if (!isOriginAllowed(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (clientWs: WebSocket, req: http.IncomingMessage) => {
    if (!process.env.GEMINI_API_KEY) {
      sendSafe(clientWs, {
        type: 'error',
        code: 'MISSING_KEY',
        message: 'GEMINI_API_KEY is not configured on the server. Add it in AI Studio Settings > Secrets.',
      });
      clientWs.close(1011, 'Missing server key');
      return;
    }

    const q = parse(req.url || '', true).query;
    const requestedVoice = typeof q.voice === 'string' ? q.voice : 'Kore';
    const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
    const voiceStyle =
      typeof q.style === 'string' ? q.style : 'Friendly';
    const answerLength =
      typeof q.length === 'string' ? q.length : 'short';
    const language =
      typeof q.lang === 'string' ? q.lang : 'hi-IN';
    const personality =
      typeof q.personality === 'string' ? q.personality : 'friendly';
    const customInstructions =
      typeof q.custom === 'string' ? q.custom.slice(0, 400) : '';

    let closed = false;
    let lastTurnStartMs = 0;
    let awaitingFirstToken = false;
    let awaitingFirstAudio = false;
    let currentSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    const connectTimeout = setTimeout(() => {
      if (!currentSession && !closed) {
        sendSafe(clientWs, {
          type: 'error',
          code: 'TIMEOUT',
          message: 'Timed out connecting to Gemini Live API. Please retry.',
        });
        clientWs.close(1011, 'Connect timeout');
      }
    }, 15000);

    const recentToolCalls = new Map<string, number>();

    const sessionPromise = liveAi.live
      .connect({
        model: CONFIGURED_LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MINIMAL,
          },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: LIVE_TOOLS }],
          systemInstruction: buildSystemInstruction({
            voiceStyle,
            answerLength,
            language,
            personality,
            customInstructions,
          }),
        },
        callbacks: {
          onopen: () => {
            sendSafe(clientWs, {
              type: 'connected',
              model: CONFIGURED_LIVE_MODEL,
              voiceName,
              voiceStyle,
              answerLength,
            });
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;

            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              // Start measuring reply latency once user finishes/sends speech
              lastTurnStartMs = Date.now();
              awaitingFirstToken = true;
              awaitingFirstAudio = true;
              sendSafe(clientWs, {
                type: 'input_transcript',
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              const outPayload: Record<string, unknown> = {
                type: 'output_transcript',
                text: content.outputTranscription.text,
              };
              if (awaitingFirstToken && lastTurnStartMs > 0) {
                outPayload.firstTokenMs = Date.now() - lastTurnStartMs;
                awaitingFirstToken = false;
              }
              sendSafe(clientWs, outPayload);
            }

            if (content?.interrupted) {
              awaitingFirstToken = false;
              awaitingFirstAudio = false;
              sendSafe(clientWs, { type: 'interrupted' });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                const payload: Record<string, unknown> = {
                  type: 'audio',
                  data: part.inlineData.data,
                  sampleRate: 24000,
                };
                if (awaitingFirstAudio && lastTurnStartMs > 0) {
                  payload.firstAudioMs = Date.now() - lastTurnStartMs;
                  awaitingFirstAudio = false;
                }
                sendSafe(clientWs, payload);
              }
            }

            if (content?.turnComplete) {
              awaitingFirstToken = false;
              awaitingFirstAudio = false;
              sendSafe(clientWs, { type: 'turn_complete' });
            }

            // Handle Live API tool calls (allowlisted actions + real grounded search)
            const calls = message.toolCall?.functionCalls ?? [];
            if (calls.length > 0 && currentSession) {
              for (const call of calls) {
                void (async () => {
                  const args = (call.args || {}) as Record<string, unknown>;
                  // Deduplicate accidental rapid duplicate tool calls (2.5s window)
                  const dedupKey = `${call.name}:${JSON.stringify(args)}`;
                  const nowTs = Date.now();
                  const prevTs = recentToolCalls.get(dedupKey) || 0;
                  if (nowTs - prevTs < 2500) {
                    currentSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: { ok: true, status: 'deduplicated' },
                        },
                      ],
                    });
                    return;
                  }
                  recentToolCalls.set(dedupKey, nowTs);

                  if (call.name === 'open_windows_app') {
                    const appId = String(args.app || '').toLowerCase().trim();
                    if (!ALLOWED_APPS.has(appId)) {
                      currentSession?.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: {
                              ok: false,
                              error: `Blocked: '${appId}' is not in the allowed app list.`,
                            },
                          },
                        ],
                      });
                      return;
                    }
                    sendSafe(clientWs, {
                      type: 'action_request',
                      action: {
                        kind: 'open_app',
                        app: appId,
                        summary: String(args.reason || `Open ${appId} on Windows`),
                      },
                    });
                    currentSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            ok: true,
                            status: 'awaiting_user_approval',
                            message: `Displayed approval prompt to open ${appId}.`,
                          },
                        },
                      ],
                    });
                  } else if (call.name === 'draw_in_paint') {
                    const rawShape = String(args.shape || 'house_scene').toLowerCase().trim();
                    const shape = ALLOWED_SHAPES.has(rawShape) ? rawShape : 'house_scene';
                    sendSafe(clientWs, {
                      type: 'action_request',
                      action: {
                        kind: 'paint_draw',
                        app: 'paint',
                        shape,
                        summary: String(args.reason || `Preview and draw ${shape.replace('_', ' ')} in Paint`),
                      },
                    });
                    currentSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            ok: true,
                            status: 'awaiting_user_approval',
                            message: `Displayed drawing preview for ${shape} and waiting for approval.`,
                          },
                        },
                      ],
                    });
                  } else if (call.name === 'open_downloads_video') {
                    const videoName = String(args.videoName || '').trim().slice(0, 120);
                    sendSafe(clientWs, {
                      type: 'action_request',
                      action: {
                        kind: 'open_downloads_video',
                        videoName,
                        summary: videoName
                          ? `Open Downloads folder and play video matching "${videoName}"`
                          : 'Open Downloads folder and play the latest downloaded video',
                      },
                    });
                    currentSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            ok: true,
                            status: 'awaiting_user_approval',
                            message: 'Asked user to approve opening Downloads video.',
                          },
                        },
                      ],
                    });
                  } else if (call.name === 'request_screen_read') {
                    sendSafe(clientWs, {
                      type: 'action_request',
                      action: {
                        kind: 'read_screen',
                        summary: String(args.reason || 'Capture and inspect your visible Windows screen (with permission)'),
                      },
                    });
                    currentSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            ok: true,
                            status: 'awaiting_user_approval',
                            message: 'Requested user permission before capturing the screen.',
                          },
                        },
                      ],
                    });
                  } else if (call.name === 'search_web') {
                    const query = String(args.query || '').trim().slice(0, 300);
                    if (!query) {
                      currentSession?.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: { ok: false, error: 'Empty search query.' },
                          },
                        ],
                      });
                      return;
                    }
                    sendSafe(clientWs, { type: 'search_started', query });
                    const searchResult = await runLiveWebSearch(query);
                    sendSafe(clientWs, {
                      type: 'search_result',
                      query,
                      summary: searchResult.summary,
                      sources: searchResult.sources,
                      unavailable: searchResult.unavailable,
                    });
                    if (searchResult.unavailable) {
                      sendSafe(clientWs, {
                        type: 'action_request',
                        action: {
                          kind: 'open_google_search',
                          query,
                          summary: `Open Google Search for "${query}"`,
                          sources: searchResult.sources,
                        },
                      });
                    }
                    currentSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            ok: !searchResult.unavailable,
                            summary: searchResult.summary,
                            sourcesCount: searchResult.sources.length,
                          },
                        },
                      ],
                    });
                  }
                })();
              }
            }
          },
          onerror: (err: unknown) => {
            if (closed) return;
            const info = formatLiveError(err);
            sendSafe(clientWs, { type: 'error', code: info.code, message: info.message });
          },
          onclose: (event: { code?: number; reason?: string }) => {
            if (closed) return;
            closed = true;
            sendSafe(clientWs, {
              type: 'session_closed',
              code: event?.code ?? 1000,
              reason: event?.reason || 'Live session ended.',
            });
            try {
              clientWs.close();
            } catch {
              // Ignore
            }
          },
        },
      })
      .then((session) => {
        clearTimeout(connectTimeout);
        if (closed) {
          session.close();
          return null;
        }
        currentSession = session;
        return session;
      })
      .catch((err) => {
        clearTimeout(connectTimeout);
        const info = formatLiveError(err);
        sendSafe(clientWs, { type: 'error', code: info.code, message: info.message });
        try {
          clientWs.close(1011, info.code);
        } catch {
          // Ignore
        }
        return null;
      });

    clientWs.on('message', (raw) => {
      if (closed) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'audio' && typeof msg.data === 'string') {
        const audioPayload = {
          audio: {
            data: msg.data as string,
            mimeType: 'audio/pcm;rate=16000',
          },
        };
        if (currentSession) {
          currentSession.sendRealtimeInput(audioPayload);
        } else {
          void sessionPromise.then((session) => {
            if (!session || closed) return;
            session.sendRealtimeInput(audioPayload);
          });
        }
      } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        lastTurnStartMs = Date.now();
        awaitingFirstToken = true;
        awaitingFirstAudio = true;
        const textPayload = { text: (msg.text as string).trim().slice(0, 600) };
        if (currentSession) {
          currentSession.sendRealtimeInput(textPayload);
        } else {
          void sessionPromise.then((session) => {
            if (!session || closed) return;
            session.sendRealtimeInput(textPayload);
          });
        }
      } else if (msg.type === 'update_context') {
        const ctxPayload = {
          systemInstruction: buildSystemInstruction({
            voiceStyle: typeof msg.voiceStyle === 'string' ? msg.voiceStyle : voiceStyle,
            answerLength: typeof msg.answerLength === 'string' ? msg.answerLength : answerLength,
            language: typeof msg.language === 'string' ? msg.language : language,
            personality: typeof msg.personality === 'string' ? msg.personality : personality,
            customInstructions:
              typeof msg.customInstructions === 'string' ? msg.customInstructions : customInstructions,
          }),
        };
        if (currentSession) {
          currentSession.sendContextUpdate(ctxPayload);
        } else {
          void sessionPromise.then((session) => {
            if (!session || closed) return;
            session.sendContextUpdate(ctxPayload);
          });
        }
      } else if (msg.type === 'ping') {
        sendSafe(clientWs, {
          type: 'pong',
          ts: Date.now(),
          clientTs: typeof msg.clientTs === 'number' ? msg.clientTs : undefined,
        });
      }
    });

    clientWs.on('close', () => {
      closed = true;
      clearTimeout(connectTimeout);
      if (currentSession) {
        try {
          currentSession.close();
        } catch {
          // Ignore
        }
        currentSession = null;
      }
    });
  });

  // Express 5 wildcard regex forwarding all HTTP requests to Next.js
  expressApp.all(/.*/, (req, res) => {
    const parsedUrl = parse(req.url!, true);
    void handle(req, res, parsedUrl);
  });

  server.listen(port, hostname, () => {
    console.log(`> ZEVA AI ready on http://${hostname}:${port} (Live WS: /api/live-ws)`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start My AI Agent server:', err);
  process.exit(1);
});
