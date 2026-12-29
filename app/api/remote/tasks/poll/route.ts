import { NextRequest, NextResponse } from 'next/server';
import { remoteRelay } from '@/lib/remote-relay';

export async function GET(req: NextRequest) {
  const dev = remoteRelay.authenticateDevice(req.headers.get('Authorization'));
  if (!dev) {
    return NextResponse.json({ error: 'Unauthorized or revoked device token.' }, { status: 401 });
  }
  const { tasks, cancelIds } = remoteRelay.pollTasksForDevice(dev);
  return NextResponse.json({ ok: true, tasks, cancelIds });
}
