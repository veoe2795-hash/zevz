import { NextRequest, NextResponse } from 'next/server';
import { remoteRelay } from '@/lib/remote-relay';

export async function GET() {
  return NextResponse.json({
    ok: true,
    devices: remoteRelay.listDevices(),
  });
}

export async function POST(req: NextRequest) {
  let body: { name?: unknown; platform?: unknown };
  try {
    body = (await req.json()) as { name?: unknown; platform?: unknown };
  } catch {
    body = {};
  }
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'My Windows PC';
  const platform =
    typeof body.platform === 'string' && body.platform.trim()
      ? body.platform.trim()
      : 'Windows 10/11';

  const { device, deviceToken } = remoteRelay.registerDevice(name, platform);
  return NextResponse.json(
    {
      ok: true,
      device,
      deviceToken,
      note: 'Copy this scoped token into your Windows Companion app (Remote Mode). Shown only once — stored on the server as a SHA-256 hash.',
    },
    { status: 201 }
  );
}
