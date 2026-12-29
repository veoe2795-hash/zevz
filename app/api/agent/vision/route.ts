import { NextRequest, NextResponse } from 'next/server';
import { ai } from '@/lib/gemini';
import { getConfiguredModels, withTransientRetry } from '@/lib/model-config';

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

/**
 * Permission-based screenshot understanding route.
 * Accepts an explicitly approved screenshot (base64, max 3 MB) to explain
 * visible forms, verify MS Paint drawings, or summarize visible desktop content.
 */
export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY is not configured on the server. Check Settings > Secrets.' },
      { status: 503 }
    );
  }

  let body: {
    imageBase64?: unknown;
    mimeType?: unknown;
    question?: unknown;
    language?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'image/png';
  const question =
    typeof body.question === 'string' && body.question.trim()
      ? body.question.trim().slice(0, 600)
      : 'Describe what is visible on this screen, list any form fields if present, or verify if a Paint drawing looks complete.';
  const language =
    body.language === 'gu-IN'
      ? 'Gujarati'
      : body.language === 'en-US'
      ? 'English'
      : 'simple natural Hindi';

  if (!rawBase64 || rawBase64.length > 4_200_000) {
    return NextResponse.json(
      { error: 'Screenshot payload must be present and under 3 MB.' },
      { status: 400 }
    );
  }
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    return NextResponse.json(
      { error: 'Only PNG, JPEG, or WebP screenshots are accepted.' },
      { status: 400 }
    );
  }

  const { textModel } = getConfiguredModels();
  try {
    const { result: interaction, attempts } = await withTransientRetry(
      () =>
        ai.interactions.create({
          model: textModel,
          input: [
            {
              type: 'image',
              mime_type: mimeType,
              data: rawBase64,
            },
            {
              type: 'text',
              text: `${question}\n\nRespond clearly in ${language}. If any password, OTP, or sensitive field appears, NEVER transcribe or repeat its value — only warn the user to enter it privately.`,
            },
          ],
          system_instruction:
            'You inspect user-approved screenshots strictly to help understand visible UI, forms, or verify completed Paint drawings. Never invent elements not visible in the image and never read out passwords or OTP values.',
          store: false,
        }),
      { maxRetries: 2, baseDelayMs: 450 }
    );

    const analysis = interaction.output_text?.trim() || '';
    if (!analysis) {
      return NextResponse.json(
        { error: 'Vision model returned an empty analysis.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      analysis,
      model: textModel,
      attempts,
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
            ? 'Gemini Vision quota reached (429). Wait a moment or check your billing tier.'
            : status === 404
            ? `Configured model "${textModel}" was not found (404).`
            : status === 503
            ? 'Gemini Vision is temporarily unavailable (503). Please try again shortly.'
            : `Screenshot analysis failed: ${msg.slice(0, 200)}`,
      },
      { status }
    );
  }
}
