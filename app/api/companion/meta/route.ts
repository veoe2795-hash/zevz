import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { getConfiguredModels } from '@/lib/model-config';

const REQUIRED_FILES = [
  'desktop_app.py',
  'companion_server.py',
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

export async function GET() {
  const root = process.cwd();
  const staticZipPath = path.resolve(root, 'public', 'downloads', 'MyAIAgent-Windows-Source.zip');
  const manifestPath = path.resolve(root, 'public', 'downloads', 'windows-bundle-manifest.json');

  let zipValid = false;
  let zipBytes = 0;
  let fileCount = 0;
  let files: Array<{ name: string; bytes: number; required?: boolean }> = [];
  let zipError: string | null = null;

  try {
    const manifestRaw = await fs.readFile(manifestPath, 'utf8');
    const manifest = JSON.parse(manifestRaw) as {
      zipBytes?: number;
      fileCount?: number;
      files?: Array<{ name: string; bytes: number; required?: boolean }>;
    };
    const stat = await fs.stat(staticZipPath);
    if (stat.isFile() && stat.size > 1024) {
      zipBytes = stat.size;
      const buf = await fs.readFile(staticZipPath);
      const parsed = await JSZip.loadAsync(buf);
      const names = Object.keys(parsed.files).filter((n) => !parsed.files[n].dir);
      const missing = REQUIRED_FILES.filter(
        (req) => !names.includes(`MyAIAgent-Windows-Companion/${req}`)
      );
      if (missing.length === 0) {
        zipValid = true;
        fileCount = names.length;
        files = manifest.files || names.map((n) => ({ name: n, bytes: 0 }));
      } else {
        zipError = `Missing required files in ZIP: ${missing.join(', ')}`;
      }
    } else {
      zipError = 'Generated ZIP file is empty or too small.';
    }
  } catch (err) {
    // Fallback inspect live windows_companion directory
    const companionDir = path.resolve(root, 'windows_companion');
    let total = 0;
    for (const name of REQUIRED_FILES) {
      const resolved = path.resolve(companionDir, name);
      if (!resolved.startsWith(companionDir + path.sep)) continue;
      try {
        const s = await fs.stat(resolved);
        files.push({ name, bytes: s.size, required: true });
        total += s.size;
      } catch {
        // missing
      }
    }
    zipValid = files.length === REQUIRED_FILES.length && total > 0;
    fileCount = files.length;
    zipBytes = total;
    zipError = err instanceof Error && !zipValid ? err.message : null;
  }

  // Check if an actual compiled Windows installer .exe has been uploaded
  let compiledInstallerUrl: string | null = null;
  let compiledInstallerSource: 'local' | 'env' | null = null;
  const envUrl = process.env.WINDOWS_INSTALLER_URL?.trim() || '';
  if (envUrl.startsWith('https://')) {
    compiledInstallerUrl = envUrl;
    compiledInstallerSource = 'env';
  } else {
    const localExe = path.resolve(root, 'public', 'downloads', 'MyAIAgentSetup.exe');
    try {
      const stat = await fs.stat(localExe);
      if (stat.isFile() && stat.size > 0) {
        compiledInstallerUrl = '/downloads/MyAIAgentSetup.exe';
        compiledInstallerSource = 'local';
      }
    } catch {
      compiledInstallerUrl = null;
    }
  }

  const { textModel, liveModel, ttsModel } = getConfiguredModels();

  return NextResponse.json({
    compiledInstallerUrl,
    compiledInstallerSource,
    installerEndpoint: '/api/companion/download-installer',
    sourceZipUrl: '/api/companion/download',
    staticZipUrl: '/downloads/MyAIAgent-Windows-Source.zip',
    sourceZipFilename: 'MyAIAgent-Windows-Source.zip',
    zipValid,
    zipBytes,
    fileCount,
    zipError,
    files,
    totalBytes: files.reduce((sum, f) => sum + f.bytes, 0),
    geminiServerConfigured: Boolean(process.env.GEMINI_API_KEY),
    textModel,
    liveModel,
    ttsModel,
  });
}
