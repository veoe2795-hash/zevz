import { NextRequest, NextResponse } from 'next/server';
import { remoteRelay } from '@/lib/remote-relay';

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !/^dev_[a-f0-9]{12}$/.test(id)) {
    return NextResponse.json({ error: 'Invalid device ID.' }, { status: 400 });
  }
  const ok = remoteRelay.revokeDevice(id);
  if (!ok) {
    return NextResponse.json({ error: 'Device not found.' }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    message: 'Device revoked and pending tasks cancelled.',
  });
}
