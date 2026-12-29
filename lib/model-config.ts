/**
 * Server-side Gemini model configuration with allowlist validation
 * and limited retry handling for transient HTTP 503 / unavailable errors.
 */

export const SUPPORTED_TEXT_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite'] as const;
export const SUPPORTED_LIVE_MODELS = ['gemini-4-live'] as const;
export const SUPPORTED_TTS_MODELS = ['gemini-3.8-flash-lite-tts'] as const;

export type SupportedTextModel = (typeof SUPPORTED_TEXT_MODELS)[number];
export type SupportedLiveModel = (typeof SUPPORTED_LIVE_MODELS)[number];
export type SupportedTtsModel = (typeof SUPPORTED_TTS_MODELS)[number];

export function resolveModel<T extends string>(
  envValue: string | undefined,
  allowlist: readonly T[],
  fallback: T
): { model: T; warning?: string } {
  const candidate = (envValue || '').trim();
  if (!candidate) return { model: fallback };
  if ((allowlist as readonly string[]).includes(candidate)) {
    return { model: candidate as T };
  }
  return {
    model: fallback,
    warning: `Configured model "${candidate}" is not in the supported allowlist (${allowlist.join(', ')}); using "${fallback}".`,
  };
}

export function getConfiguredModels() {
  const text = resolveModel(process.env.GEMINI_TEXT_MODEL, SUPPORTED_TEXT_MODELS, 'gemini-helium');
  const fastText = resolveModel(
    process.env.GEMINI_FAST_TEXT_MODEL,
    SUPPORTED_TEXT_MODELS,
    'gemini-3.5-flash-lite'
  );
  const live = resolveModel(process.env.GEMINI_LIVE_MODEL, SUPPORTED_LIVE_MODELS, 'gemini-4-live');
  const tts = resolveModel(
    process.env.GEMINI_TTS_MODEL,
    SUPPORTED_TTS_MODELS,
    'gemini-3.8-flash-lite-tts'
  );
  const warnings = [text.warning, fastText.warning, live.warning, tts.warning].filter(Boolean) as string[];
  return {
    textModel: text.model,
    fastTextModel: fastText.model,
    liveModel: live.model,
    ttsModel: tts.model,
    warnings,
    allowlists: {
      text: [...SUPPORTED_TEXT_MODELS],
      live: [...SUPPORTED_LIVE_MODELS],
      tts: [...SUPPORTED_TTS_MODELS],
    },
  };
}

export function isTransientUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const upper = msg.toUpperCase();
  return (
    upper.includes('503') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('OVERLOADED') ||
    upper.includes('ECONNRESET') ||
    upper.includes('DEADLINE_EXCEEDED')
  );
}

/**
 * Execute an async operation with bounded exponential retries on transient 503 errors.
 * Never retries auth errors, validation errors, or quota (429) responses.
 */
export async function withTransientRetry<T>(
  fn: () => Promise<T>,
  options?: { maxRetries?: number; baseDelayMs?: number }
): Promise<{ result: T; attempts: number }> {
  const maxRetries = Math.min(3, Math.max(0, options?.maxRetries ?? 2));
  const baseDelayMs = Math.max(100, options?.baseDelayMs ?? 450);

  let attempt = 0;
  while (true) {
    attempt += 1;
    try {
      const result = await fn();
      return { result, attempts: attempt };
    } catch (err) {
      if (attempt > maxRetries || !isTransientUnavailableError(err)) {
        throw err;
      }
      const delay = baseDelayMs * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
