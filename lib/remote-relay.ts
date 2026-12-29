import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

/**
 * Authenticated, permission-based Remote Task Relay store.
 *
 * Security model:
 * - Paired Windows PCs connect OUTBOUND via HTTPS polling with a scoped Bearer token.
 *   The PC never exposes port 8765 or any inbound service to the public internet.
 * - Tokens are stored ONLY as SHA-256 hashes on the server.
 * - Tasks require explicit user approval on the Windows PC for sensitive desktop actions.
 * - Immediate cancellation and device revocation are supported.
 *
 * Note: This default relay uses server memory. For multi-instance production hosting,
 * back this store with a persistent database (e.g., Firestore / PostgreSQL).
 */

export interface RemoteDeviceRecord {
  id: string;
  name: string;
  platform: string;
  tokenHash: string;
  pairedAt: string;
  lastSeenAt: string;
  activeWindow: string;
  agentState: string;
  revoked: boolean;
}

export interface RemoteDevicePublic {
  id: string;
  name: string;
  platform: string;
  pairedAt: string;
  lastSeenAt: string;
  online: boolean;
  activeWindow: string;
  agentState: string;
  revoked: boolean;
}

export type RemoteTaskStatus =
  | 'queued'
  | 'dispatched'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface RemoteTaskEvent {
  at: string;
  status: RemoteTaskStatus;
  message: string;
}

export interface RemoteTaskRecord {
  id: string;
  deviceId: string;
  actionType: string;
  payload: Record<string, unknown>;
  userText: string;
  requiresApproval: boolean;
  status: RemoteTaskStatus;
  createdAt: string;
  updatedAt: string;
  events: RemoteTaskEvent[];
  resultMessage?: string;
  verifiedWindow?: string;
  resultFileName?: string;
  resultFileMime?: string;
  resultFileBase64?: string;
}

const ALLOWED_REMOTE_ACTIONS = new Set([
  'open_app',
  'paint_draw',
  'paint_draw_plan',
  'open_google_search',
  'save_document',
  'open_downloads_video',
  'open_official_url',
  'read_screen',
]);

const ALLOWED_RESULT_MIMES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'image/png',
  'image/jpeg',
  'image/svg+xml',
]);

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function constantTimeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const ONLINE_TTL_MS = 45_000;

export class RemoteRelayStore {
  private devices = new Map<string, RemoteDeviceRecord>();
  private tasks = new Map<string, RemoteTaskRecord>();

  registerDevice(name: string, platform = 'Windows 10/11'): {
    device: RemoteDevicePublic;
    deviceToken: string;
  } {
    const cleanName = name.trim().slice(0, 60) || 'My Windows PC';
    const id = `dev_${crypto.randomBytes(6).toString('hex')}`;
    const deviceToken = `maia_${crypto.randomBytes(24).toString('base64url')}`;
    const now = new Date().toISOString();

    const record: RemoteDeviceRecord = {
      id,
      name: cleanName,
      platform: platform.trim().slice(0, 40) || 'Windows',
      tokenHash: sha256(deviceToken),
      pairedAt: now,
      lastSeenAt: now,
      activeWindow: '',
      agentState: 'idle',
      revoked: false,
    };
    this.devices.set(id, record);
    return { device: this.toPublic(record), deviceToken };
  }

  authenticateDevice(authHeader: string | null): RemoteDeviceRecord | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token || token.length < 16) return null;
    const hash = sha256(token);

    for (const dev of this.devices.values()) {
      if (!dev.revoked && constantTimeMatch(dev.tokenHash, hash)) {
        return dev;
      }
    }
    return null;
  }

  listDevices(): RemoteDevicePublic[] {
    return Array.from(this.devices.values())
      .map((d) => this.toPublic(d))
      .sort((a, b) => b.pairedAt.localeCompare(a.pairedAt));
  }

  revokeDevice(deviceId: string): boolean {
    const dev = this.devices.get(deviceId);
    if (!dev) return false;
    dev.revoked = true;
    dev.agentState = 'revoked';
    // Cancel pending tasks for revoked device immediately
    const now = new Date().toISOString();
    for (const task of this.tasks.values()) {
      if (
        task.deviceId === deviceId &&
        (task.status === 'queued' || task.status === 'dispatched' || task.status === 'running')
      ) {
        task.status = 'cancelled';
        task.resultMessage = 'Device revoked by user.';
        task.updatedAt = now;
      }
    }
    return true;
  }

  heartbeat(
    device: RemoteDeviceRecord,
    info: { activeWindow?: string; agentState?: string }
  ): RemoteDevicePublic {
    device.lastSeenAt = new Date().toISOString();
    if (typeof info.activeWindow === 'string') {
      device.activeWindow = info.activeWindow.slice(0, 140);
    }
    if (typeof info.agentState === 'string') {
      device.agentState = info.agentState.slice(0, 40);
    }
    return this.toPublic(device);
  }

  enqueueTask(input: {
    deviceId: string;
    actionType: string;
    payload: Record<string, unknown>;
    userText: string;
  }): { ok: true; task: RemoteTaskRecord } | { ok: false; error: string } {
    const dev = this.devices.get(input.deviceId);
    if (!dev || dev.revoked) {
      return { ok: false, error: 'Selected device is not paired or has been revoked.' };
    }
    if (!ALLOWED_REMOTE_ACTIONS.has(input.actionType)) {
      return { ok: false, error: `Action '${input.actionType}' is not allowed for remote relay.` };
    }

    const id = `task_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const record: RemoteTaskRecord = {
      id,
      deviceId: dev.id,
      actionType: input.actionType,
      payload: input.payload,
      userText: input.userText.slice(0, 300),
      requiresApproval: true,
      status: 'queued',
      createdAt: now,
      updatedAt: now,
      events: [{ at: now, status: 'queued', message: 'Task queued for paired Windows PC.' }],
    };
    this.tasks.set(id, record);
    return { ok: true, task: record };
  }

  private pushEvent(task: RemoteTaskRecord, status: RemoteTaskStatus, message: string) {
    const cleanMsg = message.slice(0, 180);
    const last = task.events[task.events.length - 1];
    if (last && last.status === status && last.message === cleanMsg) {
      return; // Deduplicate identical consecutive events
    }
    task.events.push({ at: new Date().toISOString(), status, message: cleanMsg });
    if (task.events.length > 30) {
      task.events.splice(0, task.events.length - 30);
    }
  }

  pollTasksForDevice(device: RemoteDeviceRecord): {
    tasks: RemoteTaskRecord[];
    cancelIds: string[];
  } {
    device.lastSeenAt = new Date().toISOString();
    const tasks: RemoteTaskRecord[] = [];
    const cancelIds: string[] = [];

    for (const task of this.tasks.values()) {
      if (task.deviceId !== device.id) continue;
      if (task.status === 'queued') {
        task.status = 'dispatched';
        task.updatedAt = new Date().toISOString();
        this.pushEvent(task, 'dispatched', 'Sent to paired Windows companion.');
        tasks.push(task);
      } else if (task.status === 'cancelled') {
        cancelIds.push(task.id);
      }
    }
    return { tasks, cancelIds };
  }

  listTasks(deviceId?: string): RemoteTaskRecord[] {
    return Array.from(this.tasks.values())
      .filter((t) => (!deviceId ? true : t.deviceId === deviceId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);
  }

  cancelTask(taskId: string): RemoteTaskRecord | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;
    if (task.status === 'completed' || task.status === 'failed') return task;
    task.status = 'cancelled';
    task.resultMessage = 'Cancelled from website.';
    task.updatedAt = new Date().toISOString();
    this.pushEvent(task, 'cancelled', 'Cancelled from website.');
    return task;
  }

  reportTaskResult(
    device: RemoteDeviceRecord,
    taskId: string,
    body: {
      ok?: boolean;
      status?: string;
      message?: string;
      verifiedWindow?: string;
      resultFileName?: string;
      resultFileMime?: string;
      resultFileBase64?: string;
    }
  ): RemoteTaskRecord | null {
    const task = this.tasks.get(taskId);
    if (!task || task.deviceId !== device.id) return null;
    if (task.status === 'cancelled') return task;

    task.status =
      body.status === 'running'
        ? 'running'
        : body.status === 'paused'
        ? 'paused'
        : body.status === 'cancelled'
        ? 'cancelled'
        : body.ok
        ? 'completed'
        : 'failed';
    task.resultMessage = typeof body.message === 'string' ? body.message.slice(0, 300) : '';
    task.verifiedWindow =
      typeof body.verifiedWindow === 'string' ? body.verifiedWindow.slice(0, 140) : undefined;
    this.pushEvent(
      task,
      task.status,
      task.resultMessage || `Status updated to ${task.status}.`
    );
    if (
      typeof body.resultFileBase64 === 'string' &&
      body.resultFileBase64.length > 0 &&
      body.resultFileBase64.length <= 700_000 &&
      typeof body.resultFileMime === 'string' &&
      ALLOWED_RESULT_MIMES.has(body.resultFileMime)
    ) {
      task.resultFileName =
        typeof body.resultFileName === 'string'
          ? body.resultFileName.replace(/[^A-Za-z0-9._\- ]+/g, '_').slice(0, 80)
          : 'result';
      task.resultFileMime = body.resultFileMime;
      task.resultFileBase64 = body.resultFileBase64;
    }
    task.updatedAt = new Date().toISOString();
    return task;
  }

  private toPublic(d: RemoteDeviceRecord): RemoteDevicePublic {
    const lastMs = Date.parse(d.lastSeenAt) || 0;
    return {
      id: d.id,
      name: d.name,
      platform: d.platform,
      pairedAt: d.pairedAt,
      lastSeenAt: d.lastSeenAt,
      online: !d.revoked && Date.now() - lastMs < ONLINE_TTL_MS,
      activeWindow: d.activeWindow,
      agentState: d.agentState,
      revoked: d.revoked,
    };
  }
}

export interface SyncedConversationMessage {
  id: string;
  deviceId: string;
  deviceName: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  source: string;
  at: string;
}

export interface SyncedActivityEvent {
  id: string;
  deviceId: string;
  deviceName: string;
  kind: 'task' | 'workflow' | 'error' | 'status' | 'output' | 'conversation';
  severity: 'info' | 'success' | 'warning' | 'error';
  title: string;
  detail: string;
  at: string;
}

export interface RemoteSyncSnapshot {
  devices: RemoteDevicePublic[];
  tasks: RemoteTaskRecord[];
  conversations: SyncedConversationMessage[];
  events: SyncedActivityEvent[];
  serverTime: string;
}

const MAX_SYNC_MESSAGES = 120;
const MAX_SYNC_EVENTS = 120;

const globalForEmitter = globalThis as unknown as { __zevaRelayBus?: EventEmitter };
export const relayEventBus = globalForEmitter.__zevaRelayBus ?? new EventEmitter();
relayEventBus.setMaxListeners(50);
globalForEmitter.__zevaRelayBus = relayEventBus;

// Keep singleton alive across Next.js dev route reloads
const globalForRelay = globalThis as unknown as {
  __myAiAgentRelay?: RemoteRelayStore;
  __zevaSyncMessages?: SyncedConversationMessage[];
  __zevaSyncEvents?: SyncedActivityEvent[];
};

const sharedMessages = globalForRelay.__zevaSyncMessages ?? [];
const sharedEvents = globalForRelay.__zevaSyncEvents ?? [];
globalForRelay.__zevaSyncMessages = sharedMessages;
globalForRelay.__zevaSyncEvents = sharedEvents;

export function pushSyncedConversation(input: {
  deviceId: string;
  deviceName: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  source?: string;
}): SyncedConversationMessage {
  const cleanText = String(input.text || '')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED]')
    .replace(/sk-[0-9A-Za-z\-_]{20,}/g, '[REDACTED]')
    .replace(/maia_[0-9A-Za-z\-_]{16,}/g, '[REDACTED]')
    .slice(0, 1200);
  const msg: SyncedConversationMessage = {
    id: `msg_${crypto.randomBytes(5).toString('hex')}`,
    deviceId: input.deviceId,
    deviceName: input.deviceName.slice(0, 60),
    role: input.role,
    text: cleanText,
    source: (input.source || 'Windows Companion').slice(0, 40),
    at: new Date().toISOString(),
  };
  sharedMessages.unshift(msg);
  if (sharedMessages.length > MAX_SYNC_MESSAGES) {
    sharedMessages.length = MAX_SYNC_MESSAGES;
  }
  relayEventBus.emit('update', { type: 'conversation', message: msg });
  return msg;
}

export function pushSyncedEvent(input: {
  deviceId: string;
  deviceName: string;
  kind: SyncedActivityEvent['kind'];
  severity?: SyncedActivityEvent['severity'];
  title: string;
  detail?: string;
}): SyncedActivityEvent {
  const cleanDetail = String(input.detail || '')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED]')
    .replace(/sk-[0-9A-Za-z\-_]{20,}/g, '[REDACTED]')
    .replace(/maia_[0-9A-Za-z\-_]{16,}/g, '[REDACTED]')
    .slice(0, 500);
  const evt: SyncedActivityEvent = {
    id: `evt_${crypto.randomBytes(5).toString('hex')}`,
    deviceId: input.deviceId,
    deviceName: input.deviceName.slice(0, 60),
    kind: input.kind,
    severity: input.severity || 'info',
    title: String(input.title || 'Event').slice(0, 120),
    detail: cleanDetail,
    at: new Date().toISOString(),
  };
  sharedEvents.unshift(evt);
  if (sharedEvents.length > MAX_SYNC_EVENTS) {
    sharedEvents.length = MAX_SYNC_EVENTS;
  }
  relayEventBus.emit('update', { type: 'event', event: evt });
  return evt;
}

export function getRemoteSyncSnapshot(store: RemoteRelayStore): RemoteSyncSnapshot {
  return {
    devices: store.listDevices(),
    tasks: store.listTasks(),
    conversations: [...sharedMessages],
    events: [...sharedEvents],
    serverTime: new Date().toISOString(),
  };
}

export const remoteRelay = globalForRelay.__myAiAgentRelay ?? new RemoteRelayStore();
globalForRelay.__myAiAgentRelay = remoteRelay;

