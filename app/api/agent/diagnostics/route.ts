import { NextResponse } from 'next/server';
import { ai } from '@/lib/gemini';
import { getConfiguredModels, withTransientRetry } from '@/lib/model-config';

export async function GET() {
  const models = getConfiguredModels();
  const hasKey = Boolean(process.env.GEMINI_API_KEY);
  if (!hasKey) {
    return NextResponse.json(
      {
        ok: false,
        keyConfigured: false,
        textModel: { id: models.textModel, available: false, latencyMs: null },
        liveModel: { id: models.liveModel, ready: false },
        ttsModel: { id: models.ttsModel, ready: false },
        modelWarnings: models.warnings,
        error: 'GEMINI_API_KEY is not set. Add it in AI Studio Settings > Secrets.',
      },
      { status: 503 }
    );
  }

  const start = Date.now();
  try {
    const { result: interaction, attempts } = await withTransientRetry(
      () =>
        ai.interactions.create({
          model: models.textModel,
          input: 'Reply with exactly: OK',
          generation_config: { thinking_level: 'minimal' },
          store: false,
        }),
      { maxRetries: 1, baseDelayMs: 400 }
    );
    const latencyMs = Date.now() - start;
    const text = interaction.output_text?.trim() || '';

    return NextResponse.json({
      ok: Boolean(text),
      keyConfigured: true,
      attempts,
      modelWarnings: models.warnings,
      textModel: {
        id: models.textModel,
        available: Boolean(text),
        latencyMs,
        reply: text.slice(0, 40),
      },
      liveModel: {
        id: models.liveModel,
        ready: true,
        endpoint: '/api/live-ws',
      },
      ttsModel: {
        id: models.ttsModel,
        ready: true,
      },
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isQuota = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
    const isAuth =
      msg.includes('401') || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED');
    const is503 = msg.includes('503') || msg.toUpperCase().includes('UNAVAILABLE');

    return NextResponse.json(
      {
        ok: false,
        keyConfigured: true,
        modelWarnings: models.warnings,
        textModel: { id: models.textModel, available: false, latencyMs: Date.now() - start },
        liveModel: { id: models.liveModel, ready: false },
        ttsModel: { id: models.ttsModel, ready: false },
        errorCode: isQuota
          ? 'QUOTA_EXCEEDED'
          : isAuth
          ? 'AUTH_ERROR'
          : is503
          ? 'SERVICE_UNAVAILABLE'
          : 'API_ERROR',
        error: isQuota
          ? 'Quota limit reached (429). Wait a moment or check your billing tier in Settings > Secrets.'
          : isAuth
          ? 'Invalid or unauthorized Gemini API key. Check AI Studio Settings > Secrets.'
          : is503
          ? 'Gemini model temporarily returned 503 Unavailable. Please retry shortly.'
          : msg.slice(0, 220),
      },
      { status: isQuota ? 429 : isAuth ? 401 : is503 ? 503 : 502 }
    );
  }
}
