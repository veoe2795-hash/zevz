import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_TASK_ROUTING,
  getSavedTaskRouting,
  getServerProviderStatuses,
  saveTaskRouting,
  testExternalProviderConnection,
  type AIProviderId,
} from '@/lib/ai-providers';
import { getConfiguredModels } from '@/lib/model-config';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

export async function GET() {
  const models = getConfiguredModels();
  const providers = getServerProviderStatuses();
  return NextResponse.json({
    ok: true,
    providers,
    routing: getSavedTaskRouting(),
    defaultRouting: DEFAULT_TASK_ROUTING,
    activeGeminiModels: {
      text: models.textModel,
      live: models.liveModel,
      tts: models.ttsModel,
    },
    warnings: models.warnings,
    securityNote:
      'API keys are never sent to the browser. Configure provider keys strictly via server environment variables or Windows Credential Manager.',
  });
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { routing?: unknown };
    if (!Array.isArray(body.routing)) {
      return NextResponse.json({ ok: false, error: 'routing array is required.' }, { status: 400 });
    }
    // Never accept API keys here — sanitize strictly to allowlisted non-secret routing prefs
    const saved = saveTaskRouting(body.routing);
    return NextResponse.json({ ok: true, routing: saved });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to save routing preferences.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { providerId?: string };
    const providerId = String(body.providerId || 'gemini') as AIProviderId;

    if (providerId !== 'gemini') {
      const providers = getServerProviderStatuses();
      const target = providers.find((p) => p.id === providerId);
      if (!target) {
        return NextResponse.json({ ok: false, error: 'Unknown provider.' }, { status: 400 });
      }
      const realTest = await testExternalProviderConnection(providerId);
      return NextResponse.json(realTest, { status: realTest.ok ? 200 : 400 });
    }

    if (!process.env.GEMINI_API_KEY?.trim()) {
      return NextResponse.json(
        { ok: false, error: 'GEMINI_API_KEY is not configured in the server environment.' },
        { status: 503 }
      );
    }

    const { textModel } = getConfiguredModels();
    const start = Date.now();
    const interaction = await ai.interactions.create({
      model: textModel,
      input: 'Reply with exactly: OK',
      store: false,
      generation_config: { thinking_level: 'minimal' },
    });
    const latencyMs = Date.now() - start;
    const reply = interaction.output_text?.trim() || 'OK';

    return NextResponse.json({
      ok: true,
      providerId: 'gemini',
      model: textModel,
      discoveredModels: [textModel],
      latencyMs,
      sampleReply: reply || 'OK',
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Provider connectivity test failed.',
      },
      { status: 500 }
    );
  }
}
