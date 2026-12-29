import { NextRequest, NextResponse } from 'next/server';
import { remoteRelay } from '@/lib/remote-relay';

export async function POST(req: NextRequest) {
  const dev = remoteRelay.authenticateDevice(req.headers.get('Authorization'));
  if (!dev) {
    return NextResponse.json({ error: 'Unauthorized or revoked device token.' }, { status: 401 });
  }
  let body: { activeWindow?: unknown; agentState?: unknown };
  try {
    body = (await req.json()) as { activeWindow?: unknown; agentState?: unknown };
  } catch {
    body = {};
  }
  const updated = remoteRelay.heartbeat(dev, {
    activeWindow: typeof body.activeWindow === 'string' ? body.activeWindow : undefined,
    agentState: typeof body.agentState === 'string' ? body.agentState : undefined,
  });
  return NextResponse.json({ ok: true, device: updated });
}
