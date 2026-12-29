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
  const routing = getSavedTaskRouting();
  const hasAnyTextProvider = providers.some((p) => p.configured && p.capabilities.text);
  const geminiReady = providers.some((p) => p.id === 'gemini' && p.configured);
  const visionReady = providers.some((p) => p.configured && p.capabilities.vision);

  return NextResponse.json({
    ok: true,
    providers,
    routing,
    defaultRouting: DEFAULT_TASK_ROUTING,
    activeGeminiModels: {
      fastText: models.fastTextModel,
      text: models.textModel,
      live: models.liveModel,
      tts: models.ttsModel,
    },
    featureReadiness: [
      { id: 'chat', label: 'Chat & Commands', ready: hasAnyTextProvider },
      { id: 'voice_live', label: 'Live Voice', ready: geminiReady },
      { id: 'tts_speech', label: 'Hindi/Gujarati TTS', ready: geminiReady },
      { id: 'vision', label: 'Screen Vision', ready: visionReady },
      { id: 'workflows', label: 'Browser & Coding Workflows', ready: hasAnyTextProvider },
      { id: 'documents', label: 'Document Studio', ready: hasAnyTextProvider },
    ],
    warnings: models.warnings,
    securityNote:
      'API keys are never entered or stored in the browser. Add server secrets in AI Studio -> Settings -> Secrets (or Windows Credential Manager in the desktop companion).',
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
        { ok: false, error: 'GEMINI_API_KEY is not configured in server Secrets.' },
        { status: 503 }
      );
    }

    const { fastTextModel, textModel } = getConfiguredModels();
    const start = Date.now();
    const interaction = await ai.interactions.create({
      model: fastTextModel,
      input: 'Reply with exactly: OK',
      store: false,
      generation_config: { thinking_level: 'minimal' },
    });
    const latencyMs = Date.now() - start;
    const reply = interaction.output_text?.trim() || 'OK';

    return NextResponse.json({
      ok: true,
      providerId: 'gemini',
      model: fastTextModel,
      discoveredModels: [fastTextModel, textModel],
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
