import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Serves a real compiled Windows installer (MyAIAgentSetup.exe) when one exists
 * on disk or redirects to a verified HTTPS WINDOWS_INSTALLER_URL.
 * Never returns a fake or empty executable.
 */
export async function GET() {
  const envUrl = process.env.WINDOWS_INSTALLER_URL?.trim() || '';
  if (envUrl.startsWith('https://')) {
    return NextResponse.redirect(envUrl, 302);
  }

  const exePath = path.resolve(process.cwd(), 'public', 'downloads', 'MyAIAgentSetup.exe');
  try {
    const stat = await fs.stat(exePath);
    if (!stat.isFile() || stat.size < 1024) {
      throw new Error('Installer missing or empty');
    }
    const buf = await fs.readFile(exePath);
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.microsoft.portable-executable',
        'Content-Disposition': 'attachment; filename="MyAIAgentSetup.exe"',
        'Content-Length': String(buf.byteLength),
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        installerAvailable: false,
        error:
          'No compiled MyAIAgentSetup.exe is available on this server yet. Linux cloud hosting cannot cross-compile a native Windows EXE. Download the verified Python Source & Build Kit (.zip) and build it with build_exe.bat + Inno Setup (or the included GitHub Actions Windows workflow).',
        sourceZipUrl: '/api/companion/download',
      },
      { status: 404 }
    );
  }
}
