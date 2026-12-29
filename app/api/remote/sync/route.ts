import { NextRequest, NextResponse } from 'next/server';
import {
  getRemoteSyncSnapshot,
  pushSyncedConversation,
  pushSyncedEvent,
  remoteRelay,
  type SyncedActivityEvent,
} from '@/lib/remote-relay';

export async function GET() {
  return NextResponse.json({
    ok: true,
    ...getRemoteSyncSnapshot(remoteRelay),
    storageMode: 'paired_relay_memory',
  });
}

/**
 * Authenticated outbound sync endpoint used by the Windows Companion to stream
 * real conversations, workflow progress, errors, and completed outputs to the dashboard.
 */
export async function POST(req: NextRequest) {
  const dev = remoteRelay.authenticateDevice(req.headers.get('Authorization'));
  if (!dev) {
    return NextResponse.json({ ok: false, error: 'Unauthorized or revoked device token.' }, { status: 401 });
  }

  let body: {
    activeWindow?: unknown;
    agentState?: unknown;
    conversation?: { role?: unknown; text?: unknown; source?: unknown };
    event?: { kind?: unknown; severity?: unknown; title?: unknown; detail?: unknown };
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const device = remoteRelay.heartbeat(dev, {
    activeWindow: typeof body.activeWindow === 'string' ? body.activeWindow : undefined,
    agentState: typeof body.agentState === 'string' ? body.agentState : undefined,
  });

  let savedMessage = null;
  if (body.conversation && typeof body.conversation.text === 'string' && body.conversation.text.trim()) {
    const roleRaw = body.conversation.role;
    const role = roleRaw === 'assistant' || roleRaw === 'system' ? roleRaw : 'user';
    savedMessage = pushSyncedConversation({
      deviceId: dev.id,
      deviceName: dev.name,
      role,
      text: body.conversation.text,
      source: typeof body.conversation.source === 'string' ? body.conversation.source : 'Windows Companion',
    });
  }

  let savedEvent = null;
  if (body.event && typeof body.event.title === 'string' && body.event.title.trim()) {
    const allowedKinds = new Set(['task', 'workflow', 'error', 'status', 'output', 'conversation']);
    const allowedSev = new Set(['info', 'success', 'warning', 'error']);
    const kind = allowedKinds.has(String(body.event.kind))
      ? (String(body.event.kind) as SyncedActivityEvent['kind'])
      : 'status';
    const severity = allowedSev.has(String(body.event.severity))
      ? (String(body.event.severity) as SyncedActivityEvent['severity'])
      : 'info';
    savedEvent = pushSyncedEvent({
      deviceId: dev.id,
      deviceName: dev.name,
      kind,
      severity,
      title: body.event.title,
      detail: typeof body.event.detail === 'string' ? body.event.detail : '',
    });
  }

  return NextResponse.json({
    ok: true,
    device,
    message: savedMessage,
    event: savedEvent,
  });
}
