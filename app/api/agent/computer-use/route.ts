import { NextRequest, NextResponse } from 'next/server';
import { ai } from '@/lib/gemini';
import { getConfiguredModels, withTransientRetry } from '@/lib/model-config';

const ALLOWED_APPS = new Set(['paint', 'excel', 'powerpoint', 'word', 'chrome']);
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    app_detected: { type: 'string' },
    summary: { type: 'string' },
    visible_controls: {
      type: 'array',
      items: { type: 'string' },
    },
    plan_steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          method: { type: 'string' },
          detail: { type: 'string' },
        },
        required: ['title', 'method', 'detail'],
      },
    },
    safety_warnings: {
      type: 'array',
      items: { type: 'string' },
    },
    verification_hint: { type: 'string' },
  },
  required: [
    'app_detected',
    'summary',
    'visible_controls',
    'plan_steps',
    'safety_warnings',
    'verification_hint',
  ],
} as const;

const VERIFY_SCHEMA = {
  type: 'object',
  properties: {
    verified: { type: 'boolean' },
    confidence: { type: 'number' },
    summary: { type: 'string' },
    issues: {
      type: 'array',
      items: { type: 'string' },
    },
    recovery_suggestion: { type: 'string' },
  },
  required: ['verified', 'confidence', 'summary', 'issues', 'recovery_suggestion'],
} as const;

/**
 * Gemini Vision semantic planning & post-action verification route for ZEVA Computer-Use.
 * Never fabricates output, never transcribes passwords/OTPs, and keeps GEMINI_API_KEY server-side.
 */
export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY is not configured on the server. Check Settings > Secrets.' },
      { status: 503 }
    );
  }

  let body: {
    mode?: unknown;
    app?: unknown;
    goal?: unknown;
    imageBase64?: unknown;
    mimeType?: unknown;
    semanticControls?: unknown;
    ocrText?: unknown;
    activeWindow?: unknown;
    language?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const mode = body.mode === 'verify' ? 'verify' : body.mode === 'plan' ? 'plan' : '';
  if (!mode) {
    return NextResponse.json({ error: 'mode must be "plan" or "verify".' }, { status: 400 });
  }

  const app = typeof body.app === 'string' ? body.app.trim().toLowerCase() : '';
  if (!ALLOWED_APPS.has(app)) {
    return NextResponse.json(
      { error: 'app must be one of: paint, excel, powerpoint, word, chrome.' },
      { status: 400 }
    );
  }

  const goal = typeof body.goal === 'string' ? body.goal.trim().slice(0, 500) : '';
  if (!goal) {
    return NextResponse.json({ error: 'goal is required.' }, { status: 400 });
  }

  const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'image/jpeg';
  if (rawBase64) {
    if (rawBase64.length > 4_200_000) {
      return NextResponse.json({ error: 'Screenshot payload must be under 3 MB.' }, { status: 400 });
    }
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      return NextResponse.json(
        { error: 'Only PNG, JPEG, or WebP screenshots are accepted.' },
        { status: 400 }
      );
    }
  }

  const controls = Array.isArray(body.semanticControls)
    ? body.semanticControls
        .slice(0, 35)
        .map((c) => {
          if (!c || typeof c !== 'object') return '';
          const rec = c as Record<string, unknown>;
          return `${String(rec.control_type || '')}: "${String(rec.name || '').slice(0, 60)}"`;
        })
        .filter(Boolean)
    : [];

  const ocrText = typeof body.ocrText === 'string' ? body.ocrText.trim().slice(0, 1200) : '';
  const activeWindow =
    typeof body.activeWindow === 'string' ? body.activeWindow.trim().slice(0, 160) : 'Unknown';
  const language =
    body.language === 'gu-IN'
      ? 'Gujarati'
      : body.language === 'en-US'
      ? 'English'
      : 'simple Hinglish/English';

  const contextLines = [
    `Target app: ${app}`,
    `User goal: ${goal}`,
    `Active window: ${activeWindow}`,
    controls.length > 0 ? `UIA semantic controls:\n- ${controls.join('\n- ')}` : 'UIA semantic controls: none provided',
    ocrText ? `OCR excerpt:\n${ocrText}` : 'OCR excerpt: none provided',
    `Respond in ${language}.`,
  ].join('\n\n');

  const inputParts: Array<
    { type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }
  > = [];
  if (rawBase64) {
    inputParts.push({ type: 'image', mime_type: mimeType, data: rawBase64 });
  }
  inputParts.push({
    type: 'text',
    text:
      mode === 'plan'
        ? `${contextLines}\n\nCreate a concise, safe, semantic-first execution plan (prefer UIA controls/native files over fixed coordinates). Keep plan_steps between 2 and 6 steps. Warn if any password/OTP/sensitive area appears and NEVER transcribe secrets.`
        : `${contextLines}\n\nVerify strictly from the provided screenshot/context whether the goal appears completed. If uncertain or no screenshot confirms it, set verified=false and explain what is missing in issues and recovery_suggestion.`,
  });

  const { textModel } = getConfiguredModels();
  const schema = mode === 'plan' ? PLAN_SCHEMA : VERIFY_SCHEMA;

  try {
    const { result: interaction, attempts } = await withTransientRetry(
      () =>
        ai.interactions.create({
          model: textModel,
          input: inputParts,
          system_instruction:
            'You are ZEVA Computer-Use Vision Planner. Prefer semantic UI controls and safe file workflows over fixed screen coordinates. Never instruct shell commands, registry edits, password/OTP entry, or CAPTCHA bypasses. Never claim verified=true without concrete visible evidence.',
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
          store: false,
        }),
      { maxRetries: 2, baseDelayMs: 450 }
    );

    const rawText = interaction.output_text?.trim() || '';
    if (!rawText) {
      return NextResponse.json(
        { error: 'Vision planner returned an empty response.' },
        { status: 502 }
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: 'Vision planner returned invalid JSON.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      mode,
      model: textModel,
      attempts,
      ...parsed,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status =
      msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
        ? 429
        : msg.includes('404')
        ? 404
        : msg.includes('503') || msg.toUpperCase().includes('UNAVAILABLE')
        ? 503
        : msg.includes('401') || msg.includes('PERMISSION_DENIED')
        ? 401
        : 502;
    return NextResponse.json(
      {
        error:
          status === 429
            ? 'Gemini Vision quota reached (429). Please retry in a moment.'
            : status === 404
            ? `Configured model "${textModel}" was not found (404).`
            : status === 503
            ? 'Gemini Vision is temporarily unavailable (503).'
            : `Computer-use vision request failed: ${msg.slice(0, 200)}`,
      },
      { status }
    );
  }
}
