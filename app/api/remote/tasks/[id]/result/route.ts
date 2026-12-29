import { NextRequest, NextResponse } from 'next/server';
import { remoteRelay } from '@/lib/remote-relay';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const dev = remoteRelay.authenticateDevice(req.headers.get('Authorization'));
  if (!dev) {
    return NextResponse.json({ error: 'Unauthorized or revoked device token.' }, { status: 401 });
  }
  const { id } = await context.params;
  let body: {
    ok?: unknown;
    status?: unknown;
    message?: unknown;
    verifiedWindow?: unknown;
    resultFileName?: unknown;
    resultFileMime?: unknown;
    resultFileBase64?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }
  const task = remoteRelay.reportTaskResult(dev, id, {
    ok: typeof body.ok === 'boolean' ? body.ok : undefined,
    status: typeof body.status === 'string' ? body.status : undefined,
    message: typeof body.message === 'string' ? body.message : undefined,
    verifiedWindow: typeof body.verifiedWindow === 'string' ? body.verifiedWindow : undefined,
    resultFileName: typeof body.resultFileName === 'string' ? body.resultFileName : undefined,
    resultFileMime: typeof body.resultFileMime === 'string' ? body.resultFileMime : undefined,
    resultFileBase64: typeof body.resultFileBase64 === 'string' ? body.resultFileBase64 : undefined,
  });
  if (!task) {
    return NextResponse.json({ error: 'Task not found for this device.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, task });
}
