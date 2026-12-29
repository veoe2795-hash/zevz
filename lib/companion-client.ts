import type {
  AllowedApp,
  AllowedShape,
  CompanionConnectionResult,
  DrawingStroke,
} from './agent-types';

export function normalizeBaseUrl(
  rawUrl: string
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL. Use http://127.0.0.1:8765' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http://127.0.0.1 or http://localhost is permitted.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost') {
    return {
      ok: false,
      error:
        'For your security, the local companion client only connects to 127.0.0.1 or localhost.',
    };
  }
  return { ok: true, url: parsed.origin };
}

export async function testCompanionConnection(
  rawUrl: string,
  pairingToken: string
): Promise<CompanionConnectionResult> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok) {
    return { reachable: false, authenticated: false, statusText: check.error };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const healthRes = await fetch(`${check.url}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (healthRes.status === 403) {
      return {
        reachable: true,
        authenticated: false,
        statusText: 'Companion blocked this website origin (HTTP 403).',
        hint: `Add "${typeof window !== 'undefined' ? window.location.origin : 'your website URL'}" to Allowed Website Origins in the Windows Companion Settings and click Reconnect Bridge.`,
      };
    }
    if (!healthRes.ok) {
      return {
        reachable: false,
        authenticated: false,
        statusText: `Companion returned HTTP ${healthRes.status} on /health.`,
      };
    }
    const healthData = (await healthRes.json()) as { binding?: string; version?: string };

    if (!pairingToken.trim()) {
      return {
        reachable: true,
        authenticated: false,
        binding: healthData.binding,
        statusText: 'Companion is running, but no pairing token is entered yet.',
        hint: 'Open the Windows Companion app, click Copy next to Pairing Token, and paste it in Settings.',
      };
    }

    const statusRes = await fetch(`${check.url}/status`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${pairingToken.trim()}` },
      signal: controller.signal,
    });

    if (statusRes.status === 401) {
      return {
        reachable: true,
        authenticated: false,
        binding: healthData.binding,
        statusText: 'Pairing token was rejected (HTTP 401).',
        hint: 'Copy the latest Pairing Token from the Windows Companion app and try again.',
      };
    }

    if (statusRes.status === 403) {
      return {
        reachable: true,
        authenticated: false,
        binding: healthData.binding,
        statusText: 'Companion blocked this website origin (HTTP 403).',
        hint: `Add "${typeof window !== 'undefined' ? window.location.origin : 'your website URL'}" to Allowed Website Origins in the Windows Companion Settings.`,
      };
    }

    if (!statusRes.ok) {
      return {
        reachable: true,
        authenticated: false,
        binding: healthData.binding,
        statusText: `Companion /status returned HTTP ${statusRes.status}.`,
      };
    }

    const statusData = (await statusRes.json()) as {
      allowed_apps?: string[];
      allowed_shapes?: string[];
      status?: { gemini_key_configured?: boolean; active_window?: string };
    };

    return {
      reachable: true,
      authenticated: true,
      binding: healthData.binding,
      activeWindow: statusData.status?.active_window,
      allowedApps: statusData.allowed_apps,
      allowedShapes: statusData.allowed_shapes,
      geminiKeyConfigured: Boolean(statusData.status?.gemini_key_configured),
      statusText: 'Connected and authenticated with Windows Companion.',
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const isHttpsToHttp =
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      check.url.startsWith('http://127.0.0.1');
    return {
      reachable: false,
      authenticated: false,
      statusText: isAbort
        ? 'Connection timed out waiting for the local Windows Companion.'
        : 'Cannot reach the Windows Companion at ' + check.url,
      hint: isHttpsToHttp
        ? 'Browser check: Chrome/Edge allow https:// to http://127.0.0.1 after you grant Local Network Access. Firefox/Safari may block mixed loopback calls — use Chrome/Edge or switch to Remote Relay in the Devices tab.'
        : 'Make sure the Windows Companion app is running and click Reconnect Bridge.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export type CompanionActionPayload =
  | { type: 'open_app'; app: AllowedApp; user_text: string }
  | { type: 'paint_draw'; shape: AllowedShape; user_text: string }
  | {
      type: 'paint_draw_plan';
      title: string;
      strokes: DrawingStroke[];
      user_text: string;
    }
  | { type: 'open_google_search'; query: string; user_text: string }
  | { type: 'save_document'; filename: string; content: string; open_editor?: boolean; user_text: string }
  | { type: 'open_downloads_video'; video_name?: string; user_text: string }
  | { type: 'open_official_url'; url: string; user_text: string }
  | { type: 'read_screen'; user_text: string };

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function sendCompanionAction(
  rawUrl: string,
  pairingToken: string,
  payload: CompanionActionPayload,
  timeoutMs = 15000
): Promise<{
  ok: boolean;
  message: string;
  verifiedWindow?: string;
  screenshotBase64?: string;
  screenshotMime?: string;
  savedFile?: string;
}> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok) {
    return { ok: false, message: check.error };
  }
  if (!pairingToken.trim()) {
    return { ok: false, message: 'Enter your Pairing Token in Settings first.' };
  }

  try {
    const res = await fetchWithTimeout(
      `${check.url}/action`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pairingToken.trim()}`,
        },
        body: JSON.stringify(payload),
      },
      timeoutMs
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      error?: string;
      verified_window?: string;
      screenshot_base64?: string;
      screenshot_mime?: string;
      saved_file?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        message: data.error || data.message || `Companion rejected action (HTTP ${res.status}).`,
      };
    }
    return {
      ok: Boolean(data.ok),
      message: data.message || 'Action completed on Windows Companion.',
      verifiedWindow: data.verified_window,
      screenshotBase64: data.screenshot_base64,
      screenshotMime: data.screenshot_mime,
      savedFile: data.saved_file,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      message: isAbort
        ? 'Timed out waiting for the Windows Companion to finish this action.'
        : 'Could not reach Windows Companion. Start the desktop app and check Local Network Access permissions.',
    };
  }
}

export async function sendCompanionEmergencyStop(
  rawUrl: string,
  pairingToken: string
): Promise<{ ok: boolean; message: string }> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok || !pairingToken.trim()) {
    return { ok: false, message: 'Companion not paired.' };
  }
  try {
    const res = await fetchWithTimeout(
      `${check.url}/emergency-stop`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pairingToken.trim()}`,
        },
      },
      3000
    );
    if (!res.ok) {
      return { ok: false, message: `Emergency stop returned HTTP ${res.status}.` };
    }
    return { ok: true, message: 'Emergency stop sent to Windows Companion.' };
  } catch {
    return { ok: false, message: 'Companion offline — local browser stop executed.' };
  }
}

export async function unpairCompanion(
  rawUrl: string,
  pairingToken: string
): Promise<{ ok: boolean; message: string }> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok || !pairingToken.trim()) {
    return { ok: true, message: 'Cleared local pairing token from browser memory.' };
  }
  try {
    const res = await fetchWithTimeout(
      `${check.url}/unpair`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${pairingToken.trim()}` },
      },
      4000
    );
    if (res.ok) {
      return {
        ok: true,
        message: 'Unpaired cleanly and rotated the token on your Windows Companion.',
      };
    }
    return {
      ok: true,
      message: 'Cleared token locally (regenerate token inside Windows app to revoke old token).',
    };
  } catch {
    return {
      ok: true,
      message: 'Cleared token from browser memory (companion appears offline).',
    };
  }
}

export async function syncZevaPrefsToCompanion(
  rawUrl: string,
  pairingToken: string,
  prefs: Record<string, unknown>
): Promise<{ ok: boolean; message: string }> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok) return { ok: false, message: check.error };
  if (!pairingToken.trim()) {
    return { ok: false, message: 'Pair with the Windows Companion before syncing preferences.' };
  }
  try {
    const res = await fetchWithTimeout(
      `${check.url}/zeva-prefs`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pairingToken.trim()}`,
        },
        body: JSON.stringify({ prefs }),
      },
      5000
    );
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string };
    if (!res.ok) {
      return { ok: false, message: data.error || `Preference sync failed (HTTP ${res.status}).` };
    }
    return { ok: Boolean(data.ok), message: data.message || 'ZEVA preferences synced to Windows Companion.' };
  } catch {
    return { ok: false, message: 'Windows Companion appears offline. Preferences remain saved in browser.' };
  }
}

export type ComputerUseApp = 'paint' | 'excel' | 'powerpoint' | 'word' | 'chrome';

export interface CompanionCapabilities {
  platform?: string;
  is_windows?: boolean;
  display_available?: boolean;
  modules?: Record<string, boolean>;
  apps_installed?: Record<string, boolean>;
  semantic_uia_available?: boolean;
  ocr_available?: boolean;
  screenshot_available?: boolean;
  browser_automation_available?: boolean;
}

export interface CompanionInspectResult {
  ok: boolean;
  active_window?: string;
  capabilities?: CompanionCapabilities;
  screenshot_captured?: boolean;
  screenshot_base64?: string;
  screenshot_mime?: string;
  semantic_controls_available?: boolean;
  semantic_controls?: Array<{
    name?: string;
    control_type?: string;
    automation_id?: string;
    enabled?: boolean;
    rect?: number[];
  }>;
  ocr_available?: boolean;
  ocr_text?: string;
  notes?: string[];
  error?: string;
}

export interface ComputerUseStep {
  id: string;
  title: string;
  detail: string;
  status: string;
  result?: string;
}

export interface CompanionComputerUseResult {
  ok: boolean;
  verified: boolean;
  status?: string;
  message: string;
  attempts?: number;
  method?: string;
  format?: string;
  saved_file?: string;
  missing_dependency?: string;
  diff_ratio?: number | null;
  steps?: ComputerUseStep[];
  verified_window?: string;
  after_screenshot_base64?: string;
  after_screenshot_mime?: string;
}

export async function fetchCompanionCapabilities(
  rawUrl: string,
  pairingToken: string
): Promise<{ ok: boolean; capabilities?: CompanionCapabilities; error?: string }> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok) return { ok: false, error: check.error };
  if (!pairingToken.trim()) return { ok: false, error: 'Enter your Pairing Token first.' };
  try {
    const res = await fetchWithTimeout(
      `${check.url}/capabilities`,
      { headers: { Authorization: `Bearer ${pairingToken.trim()}` } },
      5000
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      capabilities?: CompanionCapabilities;
      error?: string;
    };
    if (!res.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
    return { ok: Boolean(data.ok), capabilities: data.capabilities };
  } catch {
    return { ok: false, error: 'Windows Companion appears offline.' };
  }
}

export async function inspectCompanionScreen(
  rawUrl: string,
  pairingToken: string,
  goal = '',
  includeScreenshot = true
): Promise<CompanionInspectResult> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok) return { ok: false, error: check.error };
  if (!pairingToken.trim()) return { ok: false, error: 'Enter your Pairing Token first.' };
  try {
    const res = await fetchWithTimeout(
      `${check.url}/inspect`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pairingToken.trim()}`,
        },
        body: JSON.stringify({ goal, include_screenshot: includeScreenshot }),
      },
      12000
    );
    const data = (await res.json().catch(() => ({}))) as CompanionInspectResult;
    if (!res.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
    return data;
  } catch {
    return { ok: false, error: 'Could not reach Windows Companion for screen inspection.' };
  }
}

export async function runCompanionComputerUse(
  rawUrl: string,
  pairingToken: string,
  payload: { app: ComputerUseApp; goal: string; params?: Record<string, unknown> }
): Promise<CompanionComputerUseResult> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok) return { ok: false, verified: false, message: check.error };
  if (!pairingToken.trim()) {
    return { ok: false, verified: false, message: 'Enter your Pairing Token first.' };
  }
  try {
    const res = await fetchWithTimeout(
      `${check.url}/computer-use`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pairingToken.trim()}`,
        },
        body: JSON.stringify(payload),
      },
      130000
    );
    const data = (await res.json().catch(() => ({}))) as CompanionComputerUseResult & { error?: string };
    if (!res.ok && !data.message) {
      return { ok: false, verified: false, message: data.error || `HTTP ${res.status}` };
    }
    return {
      ...data,
      ok: Boolean(data.ok),
      verified: Boolean(data.verified),
      message: data.message || data.error || 'Finished.',
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      verified: false,
      message: isAbort
        ? 'Timed out waiting for Windows Companion computer-use workflow.'
        : 'Could not reach Windows Companion.',
    };
  }
}

export async function controlCompanionComputerUse(
  rawUrl: string,
  pairingToken: string,
  command: 'pause' | 'resume' | 'cancel' | 'status'
): Promise<{ ok: boolean; control?: Record<string, unknown>; error?: string }> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok) return { ok: false, error: check.error };
  if (!pairingToken.trim()) return { ok: false, error: 'Not paired.' };
  try {
    const res = await fetchWithTimeout(
      `${check.url}/computer-use/control`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pairingToken.trim()}`,
        },
        body: JSON.stringify({ command }),
      },
      4000
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      control?: Record<string, unknown>;
      error?: string;
    };
    if (!res.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
    return { ok: Boolean(data.ok), control: data.control };
  } catch {
    return { ok: false, error: 'Companion offline.' };
  }
}

export async function triggerCompanionRobotActivity(
  rawUrl: string,
  pairingToken: string,
  activity: string
): Promise<{ ok: boolean; message: string }> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok) return { ok: false, message: check.error };
  if (!pairingToken.trim()) return { ok: false, message: 'Pair with the Windows Companion first.' };
  try {
    const res = await fetchWithTimeout(
      `${check.url}/robot-activity`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pairingToken.trim()}`,
        },
        body: JSON.stringify({ activity }),
      },
      4500
    );
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
    if (!res.ok) return { ok: false, message: data.error || `HTTP ${res.status}` };
    return { ok: Boolean(data.ok), message: data.message || `Triggered ${activity}.` };
  } catch {
    return { ok: false, message: 'Windows Companion appears offline.' };
  }
}

export interface CompanionBrowserWorkflowResult {
  ok: boolean;
  verified: boolean;
  status?: string;
  gate?: string;
  current_url?: string;
  service_url?: string;
  visible_credits?: number | null;
  visible_errors?: string[];
  missing_dependency?: string;
  saved_file?: string;
  verification?: {
    verified?: boolean;
    filename?: string;
    bytes?: number;
    detected_format?: string;
    sha256?: string;
    error?: string;
  };
  attempt?: number;
  max_retries?: number;
  message: string;
}

export async function runCompanionBrowserWorkflow(
  rawUrl: string,
  pairingToken: string,
  payload:
    | {
        workflow: 'google_flow';
        prompt: string;
        credit_approval: boolean;
        timeout_s?: number;
      }
    | {
        workflow: 'ai_studio';
        requirements: string;
        attempt?: number;
      }
): Promise<CompanionBrowserWorkflowResult> {
  const check = normalizeBaseUrl(rawUrl);
  if (!check.ok) return { ok: false, verified: false, message: check.error };
  if (!pairingToken.trim()) {
    return { ok: false, verified: false, message: 'Pair with the Windows Companion first.' };
  }
  try {
    const res = await fetchWithTimeout(
      `${check.url}/browser-workflow`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pairingToken.trim()}`,
        },
        body: JSON.stringify(payload),
      },
      125000
    );
    const data = (await res.json().catch(() => ({}))) as CompanionBrowserWorkflowResult & {
      error?: string;
    };
    if (!res.ok && !data.message) {
      return { ok: false, verified: false, message: data.error || `HTTP ${res.status}` };
    }
    return {
      ...data,
      ok: Boolean(data.ok),
      verified: Boolean(data.verified),
      message: data.message || data.error || 'Finished browser workflow.',
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      verified: false,
      message: isAbort
        ? 'Timed out waiting for companion browser workflow.'
        : 'Windows Companion appears offline.',
    };
  }
}

