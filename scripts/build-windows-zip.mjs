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
];

const OPTIONAL_ASSETS = [
  'assets/ai_robot_avatar.jpg',
  'test_companion.py',
];

const SECRET_PATTERNS = [/AIza[0-9A-Za-z\-_]{30,}/, /sk-[0-9A-Za-z]{25,}/];

async function main() {
  const root = process.cwd();
  const srcDir = path.resolve(root, 'windows_companion');
  const outDir = path.resolve(root, 'public', 'downloads');
  const outZip = path.join(outDir, 'MyAIAgent-Windows-Source.zip');
  const manifestPath = path.join(outDir, 'windows-bundle-manifest.json');

  // Ensure companion assets folder has robot avatar copy
  const avatarSrc = path.resolve(root, 'public', 'images', 'ai_robot_avatar.jpg');
  const avatarDstDir = path.join(srcDir, 'assets');
  const avatarDst = path.join(avatarDstDir, 'ai_robot_avatar.jpg');
  try {
    await fs.mkdir(avatarDstDir, { recursive: true });
    await fs.copyFile(avatarSrc, avatarDst);
  } catch {
    // Non-fatal if avatar isn't present
  }

  const zip = new JSZip();
  const folder = zip.folder('MyAIAgent-Windows-Companion');
  if (!folder) throw new Error('Failed to create zip root folder');

  const entries = [];

  for (const relPath of [...REQUIRED_FILES, ...OPTIONAL_ASSETS]) {
    const resolved = path.resolve(srcDir, relPath);
    if (!resolved.startsWith(srcDir + path.sep)) {
      throw new Error(`Unsafe path rejected: ${relPath}`);
    }
    try {
      const data = await fs.readFile(resolved);
      if (data.length === 0) {
        if (REQUIRED_FILES.includes(relPath)) {
          throw new Error(`Required file is empty: ${relPath}`);
        }
        continue;
      }

      // Secret leak check on text files
      if (!relPath.endsWith('.jpg') && !relPath.endsWith('.png')) {
        const text = data.toString('utf8');
        for (const pat of SECRET_PATTERNS) {
          if (pat.test(text)) {
            throw new Error(`Blocked secret-like token found in ${relPath}`);
          }
        }
      }

      folder.file(relPath, data);
      entries.push({ name: relPath, bytes: data.length, required: REQUIRED_FILES.includes(relPath) });
    } catch (err) {
      if (REQUIRED_FILES.includes(relPath)) {
        throw new Error(`Missing required companion file: ${relPath} (${err.message})`);
      }
    }
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  if (buffer.length < 1024) {
    throw new Error(`Generated ZIP is unexpectedly small (${buffer.length} bytes)`);
  }

  // Re-open buffer to verify integrity and file count before writing
  const verifyZip = await JSZip.loadAsync(buffer);
  const verifiedNames = Object.keys(verifyZip.files).filter((n) => !verifyZip.files[n].dir);
  for (const req of REQUIRED_FILES) {
    const expected = `MyAIAgent-Windows-Companion/${req}`;
    if (!verifiedNames.includes(expected)) {
      throw new Error(`ZIP verification failed: missing ${expected}`);
    }
  }

  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(outZip, buffer);

  const manifest = {
    filename: 'MyAIAgent-Windows-Source.zip',
    zipBytes: buffer.length,
    fileCount: entries.length,
    verified: true,
    builtAt: new Date().toISOString(),
    files: entries,
  };
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));

  console.log(
    `[windows-zip] Verified ${entries.length} files -> ${outZip} (${buffer.length} bytes)`
  );
}

main().catch((err) => {
  console.error('[windows-zip] ERROR:', err);
  process.exit(1);
});
