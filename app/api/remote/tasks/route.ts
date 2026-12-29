import { NextRequest, NextResponse } from 'next/server';
import { remoteRelay } from '@/lib/remote-relay';

export async function GET(req: NextRequest) {
  const deviceId = req.nextUrl.searchParams.get('deviceId') || undefined;
  return NextResponse.json({
    ok: true,
    tasks: remoteRelay.listTasks(deviceId),
  });
}

export async function POST(req: NextRequest) {
  let body: {
    deviceId?: unknown;
    actionType?: unknown;
    payload?: unknown;
    userText?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
  const actionType = typeof body.actionType === 'string' ? body.actionType.trim() : '';
  const userText = typeof body.userText === 'string' ? body.userText.trim() : actionType;
  const payload =
    body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
      ? (body.payload as Record<string, unknown>)
      : {};

  if (!deviceId || !actionType) {
    return NextResponse.json(
      { error: 'deviceId and actionType are required.' },
      { status: 400 }
    );
  }

  const res = remoteRelay.enqueueTask({ deviceId, actionType, payload, userText });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true, task: res.task }, { status: 201 });
}
