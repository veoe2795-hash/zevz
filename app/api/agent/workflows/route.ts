import { NextRequest, NextResponse } from 'next/server';
import { ai } from '@/lib/gemini';
import { getConfiguredModels, withTransientRetry } from '@/lib/model-config';

const FLOW_SCHEMA = {
  type: 'object',
  properties: {
    concept: { type: 'string' },
    main_prompt: { type: 'string' },
    shot_list: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          shot: { type: 'number' },
          duration_sec: { type: 'number' },
          camera: { type: 'string' },
          prompt: { type: 'string' },
        },
        required: ['shot', 'duration_sec', 'camera', 'prompt'],
      },
    },
    credit_checklist: {
      type: 'array',
      items: { type: 'string' },
    },
    safety_note: { type: 'string' },
  },
  required: ['concept', 'main_prompt', 'shot_list', 'credit_checklist', 'safety_note'],
} as const;

const AI_STUDIO_PROMPT_SCHEMA = {
  type: 'object',
  properties: {
    project_summary: { type: 'string' },
    development_prompt: { type: 'string' },
    architecture_checklist: {
      type: 'array',
      items: { type: 'string' },
    },
    acceptance_checks: {
      type: 'array',
      items: { type: 'string' },
    },
    security_checks: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: [
    'project_summary',
    'development_prompt',
    'architecture_checklist',
    'acceptance_checks',
    'security_checks',
  ],
} as const;

const AI_STUDIO_REPAIR_SCHEMA = {
  type: 'object',
  properties: {
    root_cause: { type: 'string' },
    severity: { type: 'string' },
    correction_prompt: { type: 'string' },
    recheck_steps: {
      type: 'array',
      items: { type: 'string' },
    },
    can_retry_safely: { type: 'boolean' },
  },
  required: ['root_cause', 'severity', 'correction_prompt', 'recheck_steps', 'can_retry_safely'],
} as const;

const MAX_REPAIR_ATTEMPTS = 3;

function isSafePreviewUrl(raw: string): { ok: boolean; url?: string; error?: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, error: 'Invalid preview URL format.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http:// or https:// preview URLs are permitted.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs with embedded credentials are blocked.' };
  }
  const host = parsed.hostname.toLowerCase();
  // Block internal cloud metadata & private LAN ranges except explicit local dev loopback
  if (
    host === 'metadata.google.internal' ||
    host === '169.254.169.254' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.internal')
  ) {
    return { ok: false, error: 'Private LAN and cloud metadata addresses are blocked for security.' };
  }
  if (parsed.protocol === 'http:' && host !== '127.0.0.1' && host !== 'localhost') {
    return { ok: false, error: 'External preview checks require https:// (http:// is allowed only for localhost/127.0.0.1).' };
  }
  return { ok: true, url: parsed.toString() };
}

/**
 * Intelligent Browser & Coding Workflow API:
 * - mode: "flow_prompt" -> Google Flow video prompt & credit-approval checklist
 * - mode: "ai_studio_prompt" -> Google AI Studio website development prompt
 * - mode: "ai_studio_repair" -> Error root-cause & correction prompt (bounded max 3 retries)
 * - mode: "check_preview" -> Real HTTP health check on a safe preview URL (never fakes status)
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const mode = String(body.mode || '').trim();

  if (mode === 'check_preview') {
    const rawUrl = typeof body.previewUrl === 'string' ? body.previewUrl : '';
    const check = isSafePreviewUrl(rawUrl);
    if (!check.ok || !check.url) {
      return NextResponse.json({ ok: false, error: check.error || 'Unsafe URL.' }, { status: 400 });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const t0 = Date.now();
    try {
      const res = await fetch(check.url, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'ZEVAPreviewChecker/3.0' },
      });
      const latencyMs = Date.now() - t0;
      const contentType = res.headers.get('content-type') || '';
      let errorSnippet = '';
      if (contentType.includes('text/html') && res.status >= 400) {
        const txt = await res.text().catch(() => '');
        errorSnippet = txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320);
      }
      return NextResponse.json({
        ok: true,
        url: check.url,
        httpStatus: res.status,
        healthy: res.status >= 200 && res.status < 400,
        latencyMs,
        contentType,
        errorSnippet,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      return NextResponse.json({
        ok: true,
        url: check.url,
        httpStatus: 0,
        healthy: false,
        latencyMs: Date.now() - t0,
        errorSnippet:
          err instanceof Error
            ? err.name === 'AbortError'
              ? 'Preview check timed out after 7 seconds.'
              : err.message.slice(0, 200)
            : 'Could not reach preview URL.',
        checkedAt: new Date().toISOString(),
      });
    } finally {
      clearTimeout(timer);
    }
  }

  if (!process.env.GEMINI_API_KEY?.trim()) {
    return NextResponse.json(
      { ok: false, error: 'GEMINI_API_KEY is not configured on the server. Check Settings > Secrets.' },
      { status: 503 }
    );
  }

  const { textModel } = getConfiguredModels();

  try {
    if (mode === 'flow_prompt') {
      const idea = typeof body.idea === 'string' ? body.idea.trim().slice(0, 500) : '';
      const duration = typeof body.duration === 'string' ? body.duration.slice(0, 30) : '8s';
      const aspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio.slice(0, 20) : '16:9';
      const style = typeof body.style === 'string' ? body.style.slice(0, 60) : 'cinematic';
      if (!idea) {
        return NextResponse.json({ ok: false, error: 'Video idea is required.' }, { status: 400 });
      }
      const { result: interaction } = await withTransientRetry(
        () =>
          ai.interactions.create({
            model: textModel,
            input: `Prepare a production-ready Google Flow video prompt plan.\nIdea: ${idea}\nTarget duration: ${duration}\nAspect ratio: ${aspectRatio}\nVisual style: ${style}\nInclude 2 to 4 crisp shots, a pre-generation credit verification checklist, and remind the user to sign in manually and confirm credit spending.`,
            system_instruction:
              'You design safe, high-craft Google Flow video prompts. Never bypass login, OTP, CAPTCHA, or payment confirmation. Never invent credit balances.',
            response_format: { type: 'text', mime_type: 'application/json', schema: FLOW_SCHEMA },
            store: false,
          }),
        { maxRetries: 2, baseDelayMs: 450 }
      );
      const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Record<string, unknown>;
      return NextResponse.json({
        ok: true,
        mode,
        serviceUrl: 'https://labs.google/fx/tools/flow',
        model: textModel,
        ...parsed,
      });
    }

    if (mode === 'ai_studio_prompt') {
      const requirements =
        typeof body.requirements === 'string' ? body.requirements.trim().slice(0, 1200) : '';
      const stack = typeof body.stack === 'string' ? body.stack.trim().slice(0, 80) : 'Next.js + React + Tailwind';
      if (!requirements) {
        return NextResponse.json({ ok: false, error: 'Website requirements are required.' }, { status: 400 });
      }
      const { result: interaction } = await withTransientRetry(
        () =>
          ai.interactions.create({
            model: textModel,
            input: `Convert these website requirements into a clean Google AI Studio build prompt.\nTarget stack: ${stack}\nRequirements:\n${requirements}\nInclude architecture checklist, acceptance checks, and security checks (no hardcoded secrets, input validation, responsive design).`,
            system_instruction:
              'You are a senior web architect writing precise, actionable Google AI Studio website build prompts. Enforce clean architecture, accessibility, honest empty states, and strict secret hygiene.',
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: AI_STUDIO_PROMPT_SCHEMA,
            },
            store: false,
          }),
        { maxRetries: 2, baseDelayMs: 450 }
      );
      const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Record<string, unknown>;
      return NextResponse.json({
        ok: true,
        mode,
        serviceUrl: 'https://aistudio.google.com/',
        model: textModel,
        maxRetries: MAX_REPAIR_ATTEMPTS,
        ...parsed,
      });
    }

    if (mode === 'ai_studio_repair') {
      const requirements =
        typeof body.requirements === 'string' ? body.requirements.trim().slice(0, 800) : '';
      const errorLog =
        typeof body.errorLog === 'string' ? body.errorLog.trim().slice(0, 2500) : '';
      const attempt = Math.max(1, Number.parseInt(String(body.attempt || '1'), 10) || 1);
      if (!errorLog) {
        return NextResponse.json({ ok: false, error: 'Visible error or preview log is required.' }, { status: 400 });
      }
      if (attempt > MAX_REPAIR_ATTEMPTS) {
        return NextResponse.json(
          {
            ok: false,
            error: `Bounded retry limit reached (${MAX_REPAIR_ATTEMPTS}/${MAX_REPAIR_ATTEMPTS}). Review the root cause manually before continuing.`,
            retryLimitReached: true,
          },
          { status: 409 }
        );
      }
      const { result: interaction } = await withTransientRetry(
        () =>
          ai.interactions.create({
            model: textModel,
            input: `Analyze this visible build/preview error and prepare a targeted correction prompt (attempt ${attempt} of ${MAX_REPAIR_ATTEMPTS}).\nOriginal goal: ${requirements || 'Web application'}\nObserved error/log:\n${errorLog}`,
            system_instruction:
              'You diagnose real frontend/backend errors and output minimal surgical fix instructions. Never claim an error is fixed before rechecking. Never advise disabling security checks or bypassing auth.',
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: AI_STUDIO_REPAIR_SCHEMA,
            },
            store: false,
          }),
        { maxRetries: 2, baseDelayMs: 450 }
      );
      const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Record<string, unknown>;
      return NextResponse.json({
        ok: true,
        mode,
        attempt,
        maxRetries: MAX_REPAIR_ATTEMPTS,
        remainingRetries: Math.max(0, MAX_REPAIR_ATTEMPTS - attempt),
        model: textModel,
        ...parsed,
      });
    }

    return NextResponse.json(
      { ok: false, error: 'mode must be flow_prompt, ai_studio_prompt, ai_studio_repair, or check_preview.' },
      { status: 400 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = msg.includes('429')
      ? 429
      : msg.includes('503')
      ? 503
      : msg.includes('401')
      ? 401
      : 502;
    return NextResponse.json(
      { ok: false, error: `Workflow request failed: ${msg.slice(0, 220)}` },
      { status }
    );
  }
}
