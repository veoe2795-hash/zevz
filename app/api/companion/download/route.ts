import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';

const REQUIRED_FILES = [
  'desktop_app.py',
  'companion_server.py',
  'computer_use.py',
  'browser_workflows.py',
  'actions.py',
  'zeva_robot.py',
  'zeva_robot_spec.json',
  'requirements.txt',
  'config.example.json',
  'start.bat',
  'build_exe.bat',
  'installer.iss',
  'README-HINDI.md',
] as const;

const OPTIONAL_ASSETS = ['assets/ai_robot_avatar.jpg'] as const;
const SECRET_PATTERNS = [/AIza[0-9A-Za-z\-_]{30,}/, /sk-[0-9A-Za-z]{25,}/];

async function buildFreshZipBuffer(): Promise<{ buffer: Buffer; fileCount: number }> {
  const root = process.cwd();
  const companionDir = path.resolve(root, 'windows_companion');
  const zip = new JSZip();
  const folder = zip.folder('MyAIAgent-Windows-Companion');
  if (!folder) throw new Error('Could not initialize ZIP folder.');

  let count = 0;
  for (const relPath of [...REQUIRED_FILES, ...OPTIONAL_ASSETS]) {
    const resolved = path.resolve(companionDir, relPath);
    if (!resolved.startsWith(companionDir + path.sep)) continue;
    try {
      const content = await fs.readFile(resolved);
      if (content.length === 0) continue;
      if (!relPath.endsWith('.jpg') && !relPath.endsWith('.png')) {
        const txt = content.toString('utf8');
        if (SECRET_PATTERNS.some((p) => p.test(txt))) {
          throw new Error(`Security check blocked a secret-like token in ${relPath}.`);
        }
      }
      folder.file(relPath, content);
      count += 1;
    } catch (err) {
      if ((REQUIRED_FILES as readonly string[]).includes(relPath)) {
        throw new Error(`Missing required file: ${relPath} (${err instanceof Error ? err.message : 'read error'})`);
      }
    }
  }

  if (count < REQUIRED_FILES.length) {
    throw new Error(`Incomplete bundle: only ${count} files found.`);
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  if (buffer.length < 1024) {
    throw new Error('Generated ZIP was unexpectedly empty.');
  }

  return { buffer, fileCount: count };
}

export async function GET() {
  const staticZipPath = path.resolve(
    process.cwd(),
    'public',
    'downloads',
    'MyAIAgent-Windows-Source.zip'
  );

  try {
    let buffer: Buffer;
    let fileCount = 0;

    try {
      const existing = await fs.readFile(staticZipPath);
      if (existing.length > 1024) {
        const check = await JSZip.loadAsync(existing);
        const names = Object.keys(check.files).filter((n) => !check.files[n].dir);
        const hasAll = REQUIRED_FILES.every((f) =>
          names.includes(`MyAIAgent-Windows-Companion/${f}`)
        );
        if (hasAll) {
          buffer = existing;
          fileCount = names.length;
        } else {
          const rebuilt = await buildFreshZipBuffer();
          buffer = rebuilt.buffer;
          fileCount = rebuilt.fileCount;
        }
      } else {
        const rebuilt = await buildFreshZipBuffer();
        buffer = rebuilt.buffer;
        fileCount = rebuilt.fileCount;
      }
    } catch {
      const rebuilt = await buildFreshZipBuffer();
      buffer = rebuilt.buffer;
      fileCount = rebuilt.fileCount;
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="MyAIAgent-Windows-Source.zip"',
        'Content-Length': String(buffer.length),
        'X-Zip-File-Count': String(fileCount),
        'X-Zip-Bytes': String(buffer.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Could not generate a valid Windows companion ZIP archive.',
      },
      { status: 500 }
    );
  }
}
