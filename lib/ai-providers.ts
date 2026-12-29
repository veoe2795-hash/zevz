/**
 * Multi-Model AI Provider catalog, capability matrix, and task-wise routing defaults.
 *
 * Security rule: API keys are NEVER stored in frontend code or localStorage.
 * Keys live strictly in server-side environment variables (or Windows Credential Manager
 * on the desktop companion). Only non-secret routing preferences are editable in UI.
 */

export type AIProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'openrouter'
  | 'ollama'
  | 'custom_openai';

export type AITaskCategory =
  | 'fast_chat'
  | 'voice_live'
  | 'tts_speech'
  | 'vision'
  | 'computer_use'
  | 'coding'
  | 'reasoning'
  | 'browser_planning'
  | 'document_generation'
  | 'error_analysis';

export interface ProviderCapabilities {
  text: boolean;
  streaming: boolean;
  vision: boolean;
  toolCalling: boolean;
  realtimeVoice: boolean;
  tts: boolean;
  localOffline: boolean;
}

export interface AIProviderInfo {
  id: AIProviderId;
  name: string;
  envVarName: string;
  defaultBaseUrl: string;
  recommendedModels: string[];
  capabilities: ProviderCapabilities;
  configured: boolean;
  runtimeActive: boolean;
  note: string;
}

export interface TaskRoutingPreference {
  task: AITaskCategory;
  label: string;
  primaryProvider: AIProviderId;
  fallbackProvider: AIProviderId | 'none';
  selectedModel?: string;
  description: string;
}

export const AI_PROVIDER_DEFINITIONS: Omit<AIProviderInfo, 'configured' | 'runtimeActive'>[] = [
  {
    id: 'gemini',
    name: 'Google Gemini (Built-in)',
    envVarName: 'GEMINI_API_KEY',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    recommendedModels: ['gemini-helium', 'gemini-4-live', 'gemini-3.8-flash-lite-tts'],
    capabilities: {
      text: true,
      streaming: true,
      vision: true,
      toolCalling: true,
      realtimeVoice: true,
      tts: true,
      localOffline: false,
    },
    note: 'Active server-side default for chat, command planning, vision, search grounding, Live Voice, and Hindi TTS.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    envVarName: 'OPENAI_API_KEY',
    defaultBaseUrl: 'https://api.openai.com/v1',
    recommendedModels: ['gpt-4.1-mini', 'gpt-4.1'],
    capabilities: {
      text: true,
      streaming: true,
      vision: true,
      toolCalling: true,
      realtimeVoice: false,
      tts: false,
      localOffline: false,
    },
    note: 'Configure OPENAI_API_KEY in server environment variables (never in browser code).',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    envVarName: 'ANTHROPIC_API_KEY',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    recommendedModels: ['claude-sonnet-4-20250514'],
    capabilities: {
      text: true,
      streaming: true,
      vision: true,
      toolCalling: true,
      realtimeVoice: false,
      tts: false,
      localOffline: false,
    },
    note: 'Configure ANTHROPIC_API_KEY in server environment variables for coding & reasoning routing.',
  },
  {
    id: 'groq',
    name: 'Groq (Ultra-Fast Inference)',
    envVarName: 'GROQ_API_KEY',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    recommendedModels: ['llama-3.3-70b-versatile'],
    capabilities: {
      text: true,
      streaming: true,
      vision: false,
      toolCalling: true,
      realtimeVoice: false,
      tts: false,
      localOffline: false,
    },
    note: 'Optional low-latency fallback via GROQ_API_KEY in server environment variables.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    envVarName: 'OPENROUTER_API_KEY',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    recommendedModels: ['openai/gpt-4.1-mini', 'anthropic/claude-sonnet-4'],
    capabilities: {
      text: true,
      streaming: true,
      vision: true,
      toolCalling: true,
      realtimeVoice: false,
      tts: false,
      localOffline: false,
    },
    note: 'Multi-model gateway configured server-side via OPENROUTER_API_KEY.',
  },
  {
    id: 'ollama',
    name: 'Ollama (Local Windows PC)',
    envVarName: 'OLLAMA_BASE_URL',
    defaultBaseUrl: 'http://127.0.0.1:11434',
    recommendedModels: ['llama3.2', 'qwen2.5-coder'],
    capabilities: {
      text: true,
      streaming: true,
      vision: false,
      toolCalling: false,
      realtimeVoice: false,
      tts: false,
      localOffline: true,
    },
    note: 'Runs locally on the Windows PC for offline privacy; unreachable from cloud-hosted web runtime.',
  },
  {
    id: 'custom_openai',
    name: 'OpenAI-Compatible Server',
    envVarName: 'CUSTOM_AI_BASE_URL',
    defaultBaseUrl: 'https://example.com/v1',
    recommendedModels: ['custom-model'],
    capabilities: {
      text: true,
      streaming: true,
      vision: false,
      toolCalling: true,
      realtimeVoice: false,
      tts: false,
      localOffline: false,
    },
    note: 'Optional server-side endpoint via CUSTOM_AI_BASE_URL and CUSTOM_AI_API_KEY.',
  },
];

export const DEFAULT_TASK_ROUTING: TaskRoutingPreference[] = [
  {
    task: 'fast_chat',
    label: 'Fast Chat',
    primaryProvider: 'gemini',
    fallbackProvider: 'groq',
    selectedModel: 'gemini-helium',
    description: 'Short Hinglish/Hindi/English everyday conversation.',
  },
  {
    task: 'voice_live',
    label: 'Live Voice',
    primaryProvider: 'gemini',
    fallbackProvider: 'none',
    selectedModel: 'gemini-4-live',
    description: 'Bidirectional streaming voice via gemini-4-live.',
  },
  {
    task: 'tts_speech',
    label: 'Speech Output (TTS)',
    primaryProvider: 'gemini',
    fallbackProvider: 'none',
    selectedModel: 'gemini-3.8-flash-lite-tts',
    description: 'Natural Hindi/Gujarati/English speech via gemini-3.8-flash-lite-tts.',
  },
  {
    task: 'vision',
    label: 'Screen Vision',
    primaryProvider: 'gemini',
    fallbackProvider: 'openai',
    selectedModel: 'gemini-helium',
    description: 'Single approved screenshot analysis (never reads passwords/OTPs).',
  },
  {
    task: 'computer_use',
    label: 'Computer Use Planning',
    primaryProvider: 'gemini',
    fallbackProvider: 'anthropic',
    selectedModel: 'gemini-helium',
    description: 'Allowlisted Paint, Office, Downloads & app command planning.',
  },
  {
    task: 'coding',
    label: 'Coding Agent',
    primaryProvider: 'gemini',
    fallbackProvider: 'anthropic',
    selectedModel: 'gemini-helium',
    description: 'Planning, code review, error analysis, and test synthesis.',
  },
  {
    task: 'reasoning',
    label: 'Complex Reasoning',
    primaryProvider: 'gemini',
    fallbackProvider: 'openai',
    selectedModel: 'gemini-helium',
    description: 'Multi-step problem breakdown and structured explanations.',
  },
  {
    task: 'browser_planning',
    label: 'Browser Workflows',
    primaryProvider: 'gemini',
    fallbackProvider: 'none',
    selectedModel: 'gemini-helium',
    description: 'Guided, approval-gated browser and Google Flow step planning.',
  },
  {
    task: 'document_generation',
    label: 'Document Generation',
    primaryProvider: 'gemini',
    fallbackProvider: 'none',
    selectedModel: 'gemini-helium',
    description: 'Reports, summaries, notes, tables, and structured outlines.',
  },
  {
    task: 'error_analysis',
    label: 'Error Analysis',
    primaryProvider: 'gemini',
    fallbackProvider: 'groq',
    selectedModel: 'gemini-helium',
    description: 'Diagnosing failures safely and recommending corrections.',
  },
];

export const TASK_ROUTING_STORAGE_KEY = 'zeva_task_routing_v3';

const ALLOWED_PROVIDER_IDS = new Set<AIProviderId>([
  'gemini',
  'openai',
  'anthropic',
  'groq',
  'openrouter',
  'ollama',
  'custom_openai',
]);

export function sanitizeTaskRouting(input: unknown): TaskRoutingPreference[] {
  if (!Array.isArray(input)) return DEFAULT_TASK_ROUTING;
  return DEFAULT_TASK_ROUTING.map((def) => {
    const raw = input.find(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && (item as Record<string, unknown>).task === def.task
    );
    if (!raw) return def;
    const primary = String(raw.primaryProvider || def.primaryProvider) as AIProviderId;
    const fallback = String(raw.fallbackProvider || def.fallbackProvider);
    const model =
      typeof raw.selectedModel === 'string' && raw.selectedModel.trim()
        ? raw.selectedModel.trim().replace(/[^A-Za-z0-9._:/-]+/g, '').slice(0, 80)
        : def.selectedModel;
    return {
      ...def,
      primaryProvider: ALLOWED_PROVIDER_IDS.has(primary) ? primary : def.primaryProvider,
      fallbackProvider:
        fallback === 'none' || ALLOWED_PROVIDER_IDS.has(fallback as AIProviderId)
          ? (fallback as AIProviderId | 'none')
          : def.fallbackProvider,
      selectedModel: model,
    };
  });
}

const globalForRouting = globalThis as unknown as { __zevaTaskRouting?: TaskRoutingPreference[] };

export function getSavedTaskRouting(): TaskRoutingPreference[] {
  return globalForRouting.__zevaTaskRouting ?? DEFAULT_TASK_ROUTING;
}

export function saveTaskRouting(input: unknown): TaskRoutingPreference[] {
  const clean = sanitizeTaskRouting(input);
  globalForRouting.__zevaTaskRouting = clean;
  return clean;
}

export function validateProviderBaseUrl(rawUrl: string, allowLoopback = false): { ok: boolean; url?: string; error?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Invalid provider base URL.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Credentials inside URL are blocked.' };
  }
  if (
    host === 'metadata.google.internal' ||
    host === '169.254.169.254' ||
    host.endsWith('.internal')
  ) {
    return { ok: false, error: 'Blocked cloud metadata host.' };
  }
  const isLoopback = host === '127.0.0.1' || host === 'localhost';
  if (parsed.protocol !== 'https:' && !(allowLoopback && isLoopback && parsed.protocol === 'http:')) {
    return { ok: false, error: 'Provider endpoint must use https:// (or http://localhost for local Ollama).' };
  }
  return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
}

export function getServerProviderStatuses(): AIProviderInfo[] {
  const envMap: Record<AIProviderId, boolean> = {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    groq: Boolean(process.env.GROQ_API_KEY?.trim()),
    openrouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    ollama: Boolean(process.env.OLLAMA_BASE_URL?.trim()),
    custom_openai: Boolean(process.env.CUSTOM_AI_BASE_URL?.trim()),
  };

  return AI_PROVIDER_DEFINITIONS.map((def) => ({
    ...def,
    configured: envMap[def.id],
    runtimeActive: def.id === 'gemini' ? envMap.gemini : envMap[def.id],
  }));
}

export function resolveTaskRoute(
  task: AITaskCategory,
  routing: TaskRoutingPreference[],
  providers: AIProviderInfo[]
): { provider: AIProviderId; usedFallback: boolean; ready: boolean; model?: string } {
  const pref = routing.find((r) => r.task === task) || DEFAULT_TASK_ROUTING.find((r) => r.task === task)!;
  const byId = new Map(providers.map((p) => [p.id, p]));
  const primary = byId.get(pref.primaryProvider);
  if (primary?.configured && primary.runtimeActive) {
    return { provider: primary.id, usedFallback: false, ready: true, model: pref.selectedModel };
  }
  if (pref.fallbackProvider !== 'none') {
    const fb = byId.get(pref.fallbackProvider);
    if (fb?.configured && fb.runtimeActive) {
      return {
        provider: fb.id,
        usedFallback: true,
        ready: true,
        model: fb.recommendedModels[0],
      };
    }
  }
  const gemini = byId.get('gemini');
  if (gemini?.configured) {
    return {
      provider: 'gemini',
      usedFallback: pref.primaryProvider !== 'gemini',
      ready: true,
      model: gemini.recommendedModels[0],
    };
  }
  return { provider: pref.primaryProvider, usedFallback: false, ready: false };
}

export interface ProviderTestResult {
  ok: boolean;
  providerId: AIProviderId;
  latencyMs?: number;
  discoveredModels?: string[];
  model?: string;
  httpStatus?: number;
  error?: string;
}

/**
 * Perform a real server-side connectivity check against the requested AI provider.
 * API keys are read strictly from process.env and never returned or logged.
 */
export async function testExternalProviderConnection(
  providerId: Exclude<AIProviderId, 'gemini'>
): Promise<ProviderTestResult> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    let url = '';
    const headers: Record<string, string> = {};

    if (providerId === 'openai') {
      const key = process.env.OPENAI_API_KEY?.trim();
      if (!key) return { ok: false, providerId, error: 'OPENAI_API_KEY is missing in server Secrets.' };
      url = 'https://api.openai.com/v1/models';
      headers.Authorization = `Bearer ${key}`;
    } else if (providerId === 'anthropic') {
      const key = process.env.ANTHROPIC_API_KEY?.trim();
      if (!key) return { ok: false, providerId, error: 'ANTHROPIC_API_KEY is missing in server Secrets.' };
      url = 'https://api.anthropic.com/v1/models';
      headers['x-api-key'] = key;
      headers['anthropic-version'] = '2023-06-01';
    } else if (providerId === 'groq') {
      const key = process.env.GROQ_API_KEY?.trim();
      if (!key) return { ok: false, providerId, error: 'GROQ_API_KEY is missing in server Secrets.' };
      url = 'https://api.groq.com/openai/v1/models';
      headers.Authorization = `Bearer ${key}`;
    } else if (providerId === 'openrouter') {
      const key = process.env.OPENROUTER_API_KEY?.trim();
      if (!key) return { ok: false, providerId, error: 'OPENROUTER_API_KEY is missing in server Secrets.' };
      url = 'https://openrouter.ai/api/v1/models';
      headers.Authorization = `Bearer ${key}`;
    } else if (providerId === 'ollama') {
      const raw = process.env.OLLAMA_BASE_URL?.trim();
      if (!raw) return { ok: false, providerId, error: 'OLLAMA_BASE_URL is not configured on the server.' };
      const check = validateProviderBaseUrl(raw, true);
      if (!check.ok || !check.url) return { ok: false, providerId, error: check.error };
      url = `${check.url}/api/tags`;
    } else if (providerId === 'custom_openai') {
      const raw = process.env.CUSTOM_AI_BASE_URL?.trim();
      if (!raw) return { ok: false, providerId, error: 'CUSTOM_AI_BASE_URL is not configured on the server.' };
      const check = validateProviderBaseUrl(raw, true);
      if (!check.ok || !check.url) return { ok: false, providerId, error: check.error };
      url = `${check.url}/models`;
      const key = process.env.CUSTOM_AI_API_KEY?.trim();
      if (key) headers.Authorization = `Bearer ${key}`;
    }

    const res = await fetch(url, { method: 'GET', headers, signal: controller.signal });
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return {
        ok: false,
        providerId,
        httpStatus: res.status,
        latencyMs,
        error: `Provider returned HTTP ${res.status}. Verify server credential and endpoint.`,
      };
    }
    const data = (await res.json().catch(() => ({}))) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ name?: string; id?: string }>;
    };
    const list = Array.isArray(data.data)
      ? data.data.map((m) => String(m.id || '')).filter(Boolean).slice(0, 12)
      : Array.isArray(data.models)
      ? data.models.map((m) => String(m.name || m.id || '')).filter(Boolean).slice(0, 12)
      : [];
    return {
      ok: true,
      providerId,
      httpStatus: res.status,
      latencyMs,
      discoveredModels: list,
      model: list[0],
    };
  } catch (err) {
    return {
      ok: false,
      providerId,
      latencyMs: Date.now() - start,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Connection timed out after 7 seconds.'
          : err instanceof Error
          ? err.message.slice(0, 180)
          : 'Connection test failed.',
    };
  } finally {
    clearTimeout(timer);
  }
}

