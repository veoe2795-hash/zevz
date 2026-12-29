'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import {
  Download,
  Terminal,
  Shield,
  CheckCircle2,
  FileCode2,
  Laptop,
  AlertCircle,
} from 'lucide-react';
import { ALLOWED_APPS } from '@/lib/agent-types';

interface CompanionMeta {
  compiledInstallerUrl: string | null;
  compiledInstallerSource: 'local' | 'env' | null;
  installerEndpoint?: string;
  sourceZipUrl: string;
  staticZipUrl?: string;
  sourceZipFilename: string;
  zipValid: boolean;
  zipBytes: number;
  fileCount: number;
  zipError?: string | null;
  files: Array<{ name: string; bytes: number; required?: boolean }>;
  totalBytes: number;
  geminiServerConfigured: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function WindowsAppView() {
  const [meta, setMeta] = useState<CompanionMeta | null>(null);
  const [imgError, setImgError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [dlError, setDlError] = useState('');
  const [dlSuccess, setDlSuccess] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/companion/meta')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CompanionMeta | null) => {
        if (active && data) setMeta(data);
      })
      .catch(() => {
        if (active) setDlError('Could not load Windows bundle validation info.');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleVerifiedDownload = async () => {
    setDlError('');
    setDlSuccess('');
    setDownloading(true);
    try {
      const candidates = [
        meta?.sourceZipUrl || '/api/companion/download',
        meta?.staticZipUrl || '/downloads/MyAIAgent-Windows-Source.zip',
      ];
      let blob: Blob | null = null;
      for (const url of candidates) {
        try {
          const res = await fetch(url, { cache: 'no-store' });
          if (!res.ok) continue;
          const nextBlob = await res.blob();
          if (nextBlob.size > 1024) {
            blob = nextBlob;
            break;
          }
        } catch {
          // Try static fallback
        }
      }
      if (!blob) {
        throw new Error('Download check failed: received an empty or invalid ZIP file.');
      }
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = meta?.sourceZipFilename || 'MyAIAgent-Windows-Source.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      setDlSuccess(`Downloaded verified ZIP (${formatBytes(blob.size)}).`);
    } catch (err) {
      setDlError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(false);
    }
  };

  const canDownload = Boolean(meta?.zipValid && meta.zipBytes > 1024);

  return (
    <div className="space-y-10">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F1F5FF] leading-tight">
              Windows Desktop Companion v3.0
            </h1>
            <p className="text-base text-[#9BB0D6] leading-relaxed max-w-xl">
              Includes the animated draggable Floating Mini Robot (blinking eyes, animated mouth,
              side chat history, Mute/Stop/Exit), first-run setup wizard, Hindi/Gujarati/English
              voice, exact Paint preview + verification, permission-based screen reading, editable
              Allowed Website Origins, Word/LibreOffice Writer detection, and Credential Manager key
              storage.
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              {meta?.compiledInstallerUrl && (
                <a
                  href={meta.installerEndpoint || meta.compiledInstallerUrl}
                  download
                  className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Download Windows Installer (.exe)
                </a>
              )}

              <button
                type="button"
                onClick={() => void handleVerifiedDownload()}
                disabled={!canDownload || downloading}
                className={`inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  meta?.compiledInstallerUrl
                    ? 'border border-[#223963] text-[#DCE8FF] hover:bg-[#10203E]'
                    : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                }`}
              >
                <Download className="w-4 h-4" />
                {downloading
                  ? 'Downloading Verified ZIP...'
                  : canDownload
                  ? `Download Python Source & Build Kit (${formatBytes(meta!.zipBytes)})`
                  : meta
                  ? 'ZIP Validation Failed'
                  : 'Validating ZIP Bundle...'}
              </button>
            </div>

            {dlError && (
              <div className="flex items-start gap-2 rounded-lg px-3.5 py-2.5 bg-red-950/35 border border-red-700/40 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                <span>{dlError}</span>
              </div>
            )}
            {dlSuccess && <p className="text-xs text-emerald-400 font-medium">{dlSuccess}</p>}

            {!meta?.compiledInstallerUrl && (
              <p className="text-xs text-amber-200/90 leading-relaxed max-w-lg">
                Honest status: no compiled <span className="font-mono">MyAIAgentSetup.exe</span>{' '}
                exists on this Linux cloud host yet (endpoint{' '}
                <span className="font-mono">/api/companion/download-installer</span> returns 404
                until uploaded or linked via <span className="font-mono">WINDOWS_INSTALLER_URL</span>
                ). Run <span className="font-mono">build_exe.bat</span> +{' '}
                <span className="font-mono">installer.iss</span> on Windows or trigger the included{' '}
                <span className="font-mono">.github/workflows/build-windows.yml</span> GitHub
                Actions workflow to compile the real standalone installer.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#7E94BB]">
              <span className={canDownload ? 'text-emerald-400' : 'text-[#7E94BB]'}>
                {canDownload ? 'ZIP Verified' : 'Checking'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{meta ? `${meta.fileCount} files` : '—'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{meta ? formatBytes(meta.zipBytes) : '—'}</span>
              <span aria-hidden="true">·</span>
              <span>No API Key Included</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-[#1E335A] bg-[#081226] min-h-[240px]">
          {!imgError ? (
            <Image
              src="/images/desktop_companion_hero.jpg"
              alt="Windows workstation running My AI Agent desktop companion"
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              referrerPolicy="no-referrer"
              className="object-cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="flex items-center justify-center w-full h-full">
              <Laptop className="w-16 h-16 text-sky-400" strokeWidth={1.25} />
            </div>
          )}
        </div>
      </section>

      <section className="space-y-5">
        <div className="border-b border-[#182947] pb-3">
          <h2 className="text-xl font-semibold text-[#F1F5FF]">
            Installation, Floating Icon &amp; EXE Build Guide
          </h2>
          <p className="mt-1 text-sm text-[#8FA3C8]">
            Full beginner guide in simple Hindi is bundled inside as{' '}
            <span className="font-mono text-[#CFE0FF]">README-HINDI.md</span>.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-xl border border-[#182947] bg-[#081226] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sky-400 text-sm font-medium">
              <Terminal className="w-4 h-4" />
              <span>01. Extract &amp; Run</span>
            </div>
            <p className="text-sm text-[#9BB0D6] leading-relaxed">
              Unzip and double-click <span className="font-mono text-[#E8EEFC]">start.bat</span>{' '}
              (requires Python 3.11+ with PATH checked). The main app and floating circular icon open
              immediately.
            </p>
          </div>
          <div className="rounded-xl border border-[#182947] bg-[#081226] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sky-400 text-sm font-medium">
              <Shield className="w-4 h-4" />
              <span>02. Key, Folder &amp; Pairing</span>
            </div>
            <p className="text-sm text-[#9BB0D6] leading-relaxed">
              Save your Gemini API key in Credential Manager, pick your approved document save
              folder, and pair via Localhost (<span className="font-mono">127.0.0.1</span>) or
              Remote Relay token.
            </p>
          </div>
          <div className="rounded-xl border border-[#182947] bg-[#081226] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sky-400 text-sm font-medium">
              <CheckCircle2 className="w-4 h-4" />
              <span>03. Standalone Installer</span>
            </div>
            <p className="text-sm text-[#9BB0D6] leading-relaxed">
              Build <span className="font-mono text-[#E8EEFC]">MyAIAgent.exe</span> (bundled Python
              runtime) with <span className="font-mono">build_exe.bat</span> +{' '}
              <span className="font-mono">installer.iss</span>, or run the included GitHub Actions
              Windows workflow.
            </p>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#F1F5FF]">
              <FileCode2 className="w-5 h-5 text-sky-400" />
              <h2 className="text-lg font-semibold">Verified Files Inside ZIP</h2>
            </div>
            {meta && (
              <span className="font-mono text-xs tabular-nums text-[#8FA3C8]">
                Uncompressed: {formatBytes(meta.totalBytes)}
              </span>
            )}
          </div>
          <ul className="divide-y divide-[#14233F] text-sm">
            {(meta?.files ?? []).map((file) => (
              <li key={file.name} className="flex items-center justify-between py-2.5 gap-4">
                <span className="font-mono text-[#DCE8FF] truncate">{file.name}</span>
                <span className="font-mono text-xs tabular-nums text-[#7E94BB] shrink-0">
                  {formatBytes(file.bytes)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-[#F1F5FF]">External APIs &amp; Costs</h2>
            <ul className="mt-3 space-y-2 text-xs text-[#9BB0D6] leading-relaxed">
              <li>
                <strong className="text-[#E8EEFC]">Gemini API Key:</strong> Powers Live audio,
                task planning, web search grounding, and PDF extraction. Heavy usage may require a
                paid Gemini billing tier.
              </li>
              <li>
                <strong className="text-[#E8EEFC]">Online Hindi Speech (gTTS / Google STT):</strong>{' '}
                Used by the standalone Python app when online; offline fallback uses{' '}
                <span className="font-mono">pyttsx3</span>.
              </li>
              <li>
                <strong className="text-[#E8EEFC]">Remote Relay Persistence:</strong> Default relay
                stores paired device hashes in server memory; attach Firestore or PostgreSQL for
                multi-instance cloud hosting.
              </li>
            </ul>
          </div>
          <div className="border-t border-[#182947] pt-4">
            <h3 className="text-sm font-semibold text-[#F1F5FF] mb-2">Allowed Apps</h3>
            <ul className="space-y-1.5 text-xs text-[#9BB0D6]">
              {ALLOWED_APPS.map((app) => (
                <li key={app.id} className="flex items-center justify-between">
                  <span className="text-[#E8EEFC]">{app.label}</span>
                  <span>&ldquo;{app.sample}&rdquo;</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Troubleshooting, Folder Structure & Testing Checklist */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#F1F5FF]">Folder Structure</h2>
          <pre className="text-[11px] font-mono text-[#CFE0FF] bg-[#050B18] border border-[#1A2D52] rounded-lg p-3 overflow-x-auto leading-relaxed">{`windows_companion/
├── desktop_app.py
├── companion_server.py
├── actions.py
├── requirements.txt
├── start.bat
├── build_exe.bat
├── installer.iss
├── test_companion.py
└── README-HINDI.md`}</pre>
        </div>

        <div className="rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#F1F5FF]">Troubleshooting Guide</h2>
          <ul className="space-y-2 text-xs text-[#9BB0D6] leading-relaxed">
            <li>
              <strong className="text-[#E8EEFC]">HTTP 403 Origin Blocked:</strong> Copy this
              website&apos;s exact HTTPS URL into Windows Companion{' '}
              <strong>Settings → Allowed Website Origins</strong> and click{' '}
              <strong>Reconnect Bridge</strong>.
            </li>
            <li>
              <strong className="text-[#E8EEFC]">Firefox / Safari blocks 127.0.0.1:</strong> Use
              Chrome or Edge for HTTPS→loopback pairing, or switch to{' '}
              <strong>Remote Relay</strong> inside Devices.
            </li>
            <li>
              <strong className="text-[#E8EEFC]">Gemini 404 / 429 / 503:</strong> Automatic retry
              with safe offline fallback keeps Paint, apps, and Search working.
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#F1F5FF]">Windows Testing Checklist</h2>
          <ul className="space-y-1.5 text-xs text-[#9BB0D6] leading-relaxed">
            <li>☐ First-Run Wizard &amp; Floating Mini Robot launch cleanly</li>
            <li>☐ Drag robot, open chat history, test Mute / Pause / Stop / Exit</li>
            <li>☐ Test Hindi, Hinglish, Gujarati (gu-IN) &amp; English voice</li>
            <li>☐ Approve Paint drawing &amp; verify active window check</li>
            <li>☐ Test single approved screenshot (Screen Reading)</li>
            <li>☐ Confirm Ctrl+Alt+Shift+X / Esc triggers Emergency Stop</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
