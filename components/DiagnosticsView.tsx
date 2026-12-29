'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Volume2,
  Cpu,
  Globe,
  Plug,
  Paintbrush,
  FileArchive,
  CheckCircle2,
  AlertCircle,
  Play,
  ExternalLink,
} from 'lucide-react';
import type { CompanionConfig, CompanionConnectionResult } from '@/lib/agent-types';
import { testCompanionConnection } from '@/lib/companion-client';

type CheckState = 'idle' | 'running' | 'pass' | 'warn' | 'fail';

interface CheckResult {
  state: CheckState;
  summary: string;
  detail?: string;
  latencyMs?: number;
  links?: Array<{ title: string; url: string }>;
}

interface DiagnosticsViewProps {
  config: CompanionConfig;
  onConnectionResult: (res: CompanionConnectionResult) => void;
  onRequestPaintTest: () => void;
}

function StatusLabel({ state }: { state: CheckState }) {
  if (state === 'pass') return <span className="text-xs font-medium text-emerald-400">Passed</span>;
  if (state === 'warn') return <span className="text-xs font-medium text-amber-300">Notice</span>;
  if (state === 'fail') return <span className="text-xs font-medium text-red-400">Failed</span>;
  if (state === 'running') return <span className="text-xs font-medium text-sky-400">Testing...</span>;
  return <span className="text-xs text-[#6E86B0]">Not run</span>;
}

async function runSpeakerDiagnostic(config: CompanionConfig): Promise<CheckResult> {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 523.25;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);

    const t0 = performance.now();
    const res = await fetch('/api/agent/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'नमस्ते! स्पीकर टेस्ट सफल रहा।',
        language: config.language,
        voice: config.voiceName,
        style: config.voiceStyle,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        await audio.play();
        return {
          state: 'pass',
          summary: `Played chime and Gemini TTS (${config.voiceName}).`,
          latencyMs: Math.round(performance.now() - t0),
        };
      }
    }
    return {
      state: 'warn',
      summary: 'Chime played, but Gemini TTS endpoint was unavailable.',
      detail: `HTTP ${res.status} — check Gemini API quota/secrets.`,
    };
  } catch (err) {
    return {
      state: 'fail',
      summary: 'Speaker playback failed.',
      detail: err instanceof Error ? err.message : 'Audio blocked by browser.',
    };
  }
}

async function runSearchDiagnostic(): Promise<CheckResult> {
  const t0 = performance.now();
  try {
    const res = await fetch('/api/agent/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Google par search karo official Python website download',
        language: 'hi-IN',
      }),
    });
    const data = (await res.json()) as {
      response_hi?: string;
      sources?: Array<{ title: string; url: string }>;
      search_unavailable_reason?: string;
      error?: string;
    };
    const elapsed = Math.round(performance.now() - t0);
    if (!res.ok) {
      return {
        state: 'fail',
        summary: data.error || `Search test failed (HTTP ${res.status}).`,
      };
    }
    if (data.sources && data.sources.length > 0) {
      return {
        state: 'pass',
        summary: `Found ${data.sources.length} real web source(s).`,
        detail: data.response_hi,
        latencyMs: elapsed,
        links: data.sources.slice(0, 3),
      };
    }
    return {
      state: 'warn',
      summary:
        data.search_unavailable_reason ||
        'Automatic web search returned no citations; fallback opens Google Search.',
      latencyMs: elapsed,
    };
  } catch (err) {
    return {
      state: 'fail',
      summary: 'Search request failed.',
      detail: err instanceof Error ? err.message : 'Network error',
    };
  }
}

async function runGeminiDiagnostic(): Promise<CheckResult> {
  try {
    const res = await fetch('/api/agent/diagnostics');
    const data = (await res.json()) as {
      ok?: boolean;
      keyConfigured?: boolean;
      textModel?: { id?: string; available?: boolean; latencyMs?: number };
      liveModel?: { id?: string; ready?: boolean };
      error?: string;
    };
    if (res.ok && data.ok) {
      return {
        state: 'pass',
        summary: `Server key valid. ${data.textModel?.id} responded, ${data.liveModel?.id} ready.`,
        latencyMs: data.textModel?.latencyMs,
        detail: 'Actual live audio latency also depends on your network and voice round-trip.',
      };
    }
    return {
      state: 'fail',
      summary: data.error || `Diagnostics returned HTTP ${res.status}.`,
      detail: data.keyConfigured
        ? 'Verify API key permissions and quota in AI Studio Settings > Secrets.'
        : 'Add GEMINI_API_KEY in AI Studio Settings > Secrets.',
    };
  } catch (err) {
    return {
      state: 'fail',
      summary: 'Could not reach diagnostics endpoint.',
      detail: err instanceof Error ? err.message : 'Network error',
    };
  }
}

async function runZipDiagnostic(): Promise<CheckResult> {
  try {
    const res = await fetch('/api/companion/meta');
    const data = (await res.json()) as {
      zipValid?: boolean;
      zipBytes?: number;
      fileCount?: number;
      zipError?: string | null;
    };
    if (res.ok && data.zipValid && (data.zipBytes || 0) > 1024) {
      return {
        state: 'pass',
        summary: `ZIP verified: ${data.fileCount} files, ${((data.zipBytes || 0) / 1024).toFixed(1)} KB.`,
        detail: 'All required Python scripts, build scripts, and README-HINDI.md are present.',
      };
    }
    return {
      state: 'fail',
      summary: data.zipError || 'ZIP validation failed.',
    };
  } catch (err) {
    return {
      state: 'fail',
      summary: 'Could not verify ZIP metadata.',
      detail: err instanceof Error ? err.message : 'Network error',
    };
  }
}

function DiagnosticCard({
  icon: Icon,
  title,
  result,
  actionLabel,
  onRun,
  extra,
}: {
  icon: typeof Mic;
  title: string;
  result: CheckResult;
  actionLabel: string;
  onRun: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[#182947] bg-[#081226] p-5 flex flex-col justify-between gap-4">
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Icon className="w-5 h-5 text-sky-400 shrink-0" />
            <h2 className="text-base font-semibold text-[#F1F5FF]">{title}</h2>
          </div>
          <StatusLabel state={result.state} />
        </div>

        <p className="text-sm text-[#CFE0FF] leading-relaxed">{result.summary}</p>
        {result.detail && <p className="text-xs text-[#8FA3C8] leading-relaxed">{result.detail}</p>}
        {extra}

        {result.links && result.links.length > 0 && (
          <ul className="space-y-1 pt-1">
            {result.links.map((l) => (
              <li key={l.url}>
                <a
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline"
                >
                  <span className="truncate max-w-[260px]">{l.title}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#14233F]">
        <span className="font-mono text-xs tabular-nums text-[#7E94BB]">
          {typeof result.latencyMs === 'number' ? `Latency: ${result.latencyMs} ms` : 'Ready'}
        </span>
        <button
          type="button"
          disabled={result.state === 'running'}
          onClick={onRun}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#12264B] hover:bg-[#2563EB] disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-3 h-3" />
          {actionLabel}
        </button>
      </div>
    </section>
  );
}

export function DiagnosticsView({
  config,
  onConnectionResult,
  onRequestPaintTest,
}: DiagnosticsViewProps) {
  const [mic, setMic] = useState<CheckResult>({
    state: 'idle',
    summary: 'Checks permission, live level, and echo cancellation.',
  });
  const [micMeter, setMicMeter] = useState(0);
  const [speaker, setSpeaker] = useState<CheckResult>({
    state: 'idle',
    summary: 'Plays a test tone and Hindi TTS sample.',
  });
  const [gemini, setGemini] = useState<CheckResult>({
    state: 'idle',
    summary: 'Verifies GEMINI_API_KEY, text model latency, and gemini-4-live readiness.',
  });
  const [search, setSearch] = useState<CheckResult>({
    state: 'idle',
    summary: 'Runs a real grounded web search and displays returned sources.',
  });
  const [pairing, setPairing] = useState<CheckResult>({
    state: 'idle',
    summary: 'Tests localhost connection and Bearer token authentication.',
  });
  const [zipCheck, setZipCheck] = useState<CheckResult>({
    state: 'idle',
    summary: 'Verifies the Windows companion ZIP is non-empty and complete.',
  });

  const meterStopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      meterStopRef.current?.();
    };
  }, []);

  const handleMicTest = async () => {
    meterStopRef.current?.();
    setMic({ state: 'running', summary: 'Listening for 3 seconds — speak softly into your mic...' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: config.echoCancellation,
          noiseSuppression: config.noiseSuppression,
          autoGainControl: true,
        },
      });
      const track = stream.getAudioTracks()[0];
      const settings = track.getSettings();
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      let peak = 0;
      let stopped = false;

      const interval = window.setInterval(() => {
        if (stopped) return;
        analyser.getByteFrequencyData(buf);
        const avg = buf.reduce((s, v) => s + v, 0) / buf.length / 255;
        if (avg > peak) peak = avg;
        setMicMeter(Math.min(100, Math.round(avg * 260)));
      }, 60);

      const finish = () => {
        if (stopped) return;
        stopped = true;
        window.clearInterval(interval);
        for (const t of stream.getTracks()) t.stop();
        void ctx.close().catch(() => {});
        setMicMeter(0);
        const ec = settings.echoCancellation ? 'ON' : 'Unsupported/OFF';
        const ns = settings.noiseSuppression ? 'ON' : 'Unsupported/OFF';
        setMic({
          state: peak > 0.03 ? 'pass' : 'warn',
          summary:
            peak > 0.03
              ? 'Microphone detected live audio cleanly.'
              : 'Microphone connected, but input volume was very low.',
          detail: `Echo cancellation: ${ec} · Noise suppression: ${ns} · Peak: ${Math.round(peak * 100)}%`,
        });
      };

      const timeout = window.setTimeout(finish, 3000);
      meterStopRef.current = () => {
        window.clearTimeout(timeout);
        finish();
      };
    } catch (err) {
      setMic({
        state: 'fail',
        summary: 'Microphone test failed.',
        detail: err instanceof Error ? err.message : 'Permission denied or no mic found.',
      });
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#182947] pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F5FF]">
          Diagnostics
        </h1>
        <p className="mt-1.5 text-sm text-[#8FA3C8]">
          Run real end-to-end checks for your microphone, speaker, Gemini Live API, web search,
          Windows ZIP bundle, and local companion pairing.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <DiagnosticCard
          icon={Mic}
          title="Microphone & Echo Cancellation"
          result={mic}
          actionLabel="Test Mic"
          onRun={() => void handleMicTest()}
          extra={
            mic.state === 'running' ? (
              <div className="h-2 w-full rounded-full bg-[#050B18] overflow-hidden border border-[#1E335A]">
                <div
                  className="h-full bg-sky-400 transition-all duration-75"
                  style={{ width: `${micMeter}%` }}
                />
              </div>
            ) : null
          }
        />

        <DiagnosticCard
          icon={Volume2}
          title="Speaker & Hindi Voice"
          result={speaker}
          actionLabel="Test Speaker"
          onRun={() => {
            setSpeaker({ state: 'running', summary: 'Playing chime and Hindi voice sample...' });
            void runSpeakerDiagnostic(config).then(setSpeaker);
          }}
        />

        <DiagnosticCard
          icon={Cpu}
          title="Gemini API & Live Model"
          result={gemini}
          actionLabel="Test Gemini"
          onRun={() => {
            setGemini({ state: 'running', summary: 'Contacting server-side Gemini API...' });
            void runGeminiDiagnostic().then(setGemini);
          }}
        />

        <DiagnosticCard
          icon={Globe}
          title="Internet Search Grounding"
          result={search}
          actionLabel="Test Search"
          onRun={() => {
            setSearch({ state: 'running', summary: 'Running live grounded web search...' });
            void runSearchDiagnostic().then(setSearch);
          }}
        />

        <DiagnosticCard
          icon={Plug}
          title="Windows Companion Pairing"
          result={pairing}
          actionLabel="Test Pairing"
          onRun={() => {
            setPairing({ state: 'running', summary: `Checking ${config.baseUrl}...` });
            void testCompanionConnection(config.baseUrl, config.pairingToken).then((result) => {
              onConnectionResult(result);
              setPairing({
                state: result.authenticated ? 'pass' : result.reachable ? 'warn' : 'fail',
                summary: result.statusText,
                detail: result.hint || (result.binding ? `Binding: ${result.binding}` : undefined),
              });
            });
          }}
        />

        <DiagnosticCard
          icon={FileArchive}
          title="Windows ZIP Integrity"
          result={zipCheck}
          actionLabel="Verify ZIP"
          onRun={() => {
            setZipCheck({ state: 'running', summary: 'Validating ZIP archive and manifest...' });
            void runZipDiagnostic().then(setZipCheck);
          }}
        />

        <section className="md:col-span-2 rounded-xl border border-[#182947] bg-[#081226] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Paintbrush className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-[#F1F5FF]">
                Paint Launch Test (Windows Only)
              </h2>
              <p className="mt-1 text-sm text-[#8FA3C8]">
                Opens the approval modal to launch Microsoft Paint via your paired Windows
                Companion app. Requires testing directly on a Windows 10/11 PC.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestPaintTest}
            className="px-4 py-2.5 text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            Test Paint Launch
          </button>
        </section>
      </div>

      <section className="rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-3 text-sm">
        <h2 className="text-base font-semibold text-[#F1F5FF]">Verification Scope</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[#9BB0D6]">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Tested in this environment: Next.js production build, ESLint, Python syntax
              (py_compile), ZIP archive integrity (unzip -t), secret scanning, and Gemini Live
              WebSocket server startup.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Requires testing on your Windows 10/11 PC: start.bat virtual environment, PyAudio
              microphone capture, Windows Credential Manager storage, MS Paint launch/drawing focus,
              PyInstaller EXE compile, and Inno Setup installer build.
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
