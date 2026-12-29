import { NextRequest, NextResponse } from 'next/server';
import { audioAi } from '@/lib/gemini';
import { getConfiguredModels, withTransientRetry } from '@/lib/model-config';
import { sharedTtsCache, TtsPhraseCache } from '@/lib/tts-cache';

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

/**
 * Text-to-Speech route supporting both:
 * - Streaming raw PCM (stream: true) -> 24kHz mono 16-bit LE chunks emitted immediately
 *   as Gemini synthesizes them, drastically reducing time-to-first-audio.
 * - Unary WAV JSON (default) -> backward compatible full audio payload.
 */
export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY is not configured on the server.' },
      { status: 503 }
    );
  }

  let body: {
    text?: unknown;
    language?: unknown;
    voice?: unknown;
    style?: unknown;
    emotion?: unknown;
    speechRate?: unknown;
    stream?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const rawText = typeof body.text === 'string' ? body.text.trim() : '';
  if (!rawText) {
    return NextResponse.json({ error: 'Text is required for speech output.' }, { status: 400 });
  }

  const text = rawText.slice(0, 600);
  const wantStream = body.stream === true || req.nextUrl.searchParams.get('stream') === '1';
  const language =
    body.language === 'en-US' || body.language === 'en-IN' || body.language === 'gu-IN'
      ? body.language
      : 'hi-IN';
  const requestedVoice = typeof body.voice === 'string' ? body.voice : 'Kore';
  const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
  const styleKey =
    body.style === 'Professional'
      ? 'Professional'
      : body.style === 'Relaxed'
      ? 'Relaxed'
      : 'Friendly';
  const emotionKey = typeof body.emotion === 'string' ? body.emotion : 'neutral';

  const emotionHint =
    emotionKey === 'excited' || emotionKey === 'happy'
      ? 'bright, warm, smiling tone'
      : emotionKey === 'caring' || emotionKey === 'sad' || emotionKey === 'worried' || emotionKey === 'frustrated'
      ? 'gentle, soothing, supportive tone'
      : emotionKey === 'playful'
      ? 'light, cheerful, playful tone'
      : '';
  const rateNum = typeof body.speechRate === 'number' ? Math.max(0.75, Math.min(1.35, body.speechRate)) : 1;
  const paceHint = rateNum > 1.12 ? 'brisk energetic pace' : rateNum < 0.88 ? 'unhurried gentle pace' : 'snappy natural pace';

  const baseStyle =
    styleKey === 'Professional'
      ? 'Polite, crisp, clear female AI assistant'
      : styleKey === 'Relaxed'
      ? 'Soft, relaxed, soothing female AI companion'
      : 'Warm, friendly, responsive female AI companion speaking naturally';
  const stylePrompt = [baseStyle, emotionHint, paceHint].filter(Boolean).join(', ');

  const start = Date.now();
  const baseCacheKey = TtsPhraseCache.buildKey({
    text,
    language,
    voice,
    style: styleKey,
    emotion: emotionKey,
    speechRate: rateNum,
  });
  const cacheKey = wantStream ? `pcm|${baseCacheKey}` : baseCacheKey;
  const cached = sharedTtsCache.get(cacheKey);

  if (cached) {
    if (wantStream) {
      const bytes = Buffer.from(cached.audioBase64, 'base64');
      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Audio-Format': 'pcm_l16_24000',
          'X-Audio-Cached': 'true',
          'Cache-Control': 'no-store',
        },
      });
    }
    return NextResponse.json({
      audioBase64: cached.audioBase64,
      mimeType: cached.mimeType,
      voice: cached.voice,
      cached: true,
      latencyMs: Date.now() - start,
    });
  }

  if (req.signal.aborted) {
    return new NextResponse(null, { status: 499 });
  }

  const { ttsModel } = getConfiguredModels();

  if (wantStream) {
    try {
      const stream = await audioAi.interactions.create({
        model: ttsModel,
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style: stylePrompt,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language,
              voice,
            },
          ],
        },
        stream: true,
        store: false,
      });

      const chunks: Buffer[] = [];
      let totalBytes = 0;

      const readable = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            for await (const event of stream) {
              if (req.signal.aborted) break;
              if (
                event.event_type === 'step.delta' &&
                event.delta.type === 'audio' &&
                event.delta.data
              ) {
                const buf = Buffer.from(event.delta.data, 'base64');
                if (buf.length > 0) {
                  controller.enqueue(new Uint8Array(buf));
                  if (text.length <= 180 && totalBytes < 800_000) {
                    chunks.push(buf);
                    totalBytes += buf.length;
                  }
                }
              }
            }
            if (!req.signal.aborted && chunks.length > 0 && text.length <= 180) {
              const combined = Buffer.concat(chunks);
              sharedTtsCache.set(cacheKey, text, {
                audioBase64: combined.toString('base64'),
                mimeType: 'audio/l16',
                voice,
              });
            }
            controller.close();
          } catch (streamErr) {
            try {
              controller.error(streamErr);
            } catch {
              // already closed
            }
          }
        },
      });

      return new Response(readable, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Audio-Format': 'pcm_l16_24000',
          'X-Audio-Cached': 'false',
          'Cache-Control': 'no-cache, no-transform',
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message.slice(0, 220) : 'Streaming TTS error';
      const isQuota = message.includes('429') || message.includes('RESOURCE_EXHAUSTED');
      return NextResponse.json(
        {
          error: isQuota
            ? 'Gemini TTS quota limit reached. Please wait a moment or check your billing tier.'
            : `Gemini TTS unavailable: ${message}`,
        },
        { status: isQuota ? 429 : 502 }
      );
    }
  }

  try {
    const { result: interaction } = await withTransientRetry(
      () =>
        audioAi.interactions.create({
          model: ttsModel,
          input: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: stylePrompt,
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language,
                voice,
              },
            ],
          },
          store: false,
        }),
      { maxRetries: 1, baseDelayMs: 200 }
    );

    const audio = interaction.output_audio;
    if (!audio?.data) {
      return NextResponse.json(
        { error: 'Gemini TTS returned no audio payload.' },
        { status: 502 }
      );
    }

    const mimeType = audio.mime_type || 'audio/wav';
    sharedTtsCache.set(cacheKey, text, {
      audioBase64: audio.data,
      mimeType,
      voice,
    });

    return NextResponse.json({
      audioBase64: audio.data,
      mimeType,
      voice,
      cached: false,
      latencyMs: Date.now() - start,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message.slice(0, 220) : 'TTS error';
    const isQuota = message.includes('429') || message.includes('RESOURCE_EXHAUSTED');
    return NextResponse.json(
      {
        error: isQuota
          ? 'Gemini TTS quota limit reached. Please wait a moment or check your billing tier.'
          : `Gemini TTS unavailable: ${message}`,
      },
      { status: isQuota ? 429 : 502 }
    );
  }
}
