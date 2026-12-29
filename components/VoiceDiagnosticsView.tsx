'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Activity, Zap, ShieldCheck, AlertCircle, VolumeX, RefreshCw } from 'lucide-react';
import type { VoiceLatencyMetrics } from '@/lib/use-gemini-live';
import type { ZevaVoiceState, ZevaWakeMode } from '@/lib/zeva-spec';

export interface RestVoiceMetrics {
  commandMs: number | null;
  ttsFirstAudioMs: number | null;
  ttsCached: boolean;
}

interface VoiceDiagnosticsViewProps {
  connected: boolean;
  activeModel: string;
  voiceMetrics: VoiceLatencyMetrics;
  restMetrics?: RestVoiceMetrics;
  wakeSupported: boolean;
  wakeActive: boolean;
  wakeMode: ZevaWakeMode;
  wakeVoiceState: ZevaVoiceState;
  wakeBrowserNote: string;
  lastWakeLatencyMs: number | null;
  lastEndOfSpeechMs: number | null;
  lastHeard: string;
  wakeError: string | null;
  bargeInEnabled: boolean;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  onStartLive: () => void;
  onStopLive: () => void;
  onInterrupt: () => void;
  onPingLive?: () => void;
  onResetMetrics?: () => void;
  onToggleWakeStandby: () => void;
}

interface MetricRowProps {
  label: string;
  valueMs: number | null;
  targetLabel: string;
  targetMaxMs: number;
  note: string;
}

function MetricRow({ label, valueMs, targetLabel, targetMaxMs, note }: MetricRowProps) {
  const status =
    valueMs === null
      ? { text: 'Not measured yet', cls: 'text-[#7e94bb]' }
      : valueMs <= targetMaxMs
      ? { text: 'Within target', cls: 'text-emerald-400' }
      : valueMs <= targetMaxMs * 1.7
      ? { text: 'Moderate', cls: 'text-amber-300' }
      : { text: 'Above target', cls: 'text-rose-400' };

  return (
    <div className="rounded-xl border border-blue-400/15 bg-[#0a1126]/70 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#b7c7e8]">{label}</span>
        <span className={`text-[11px] font-medium ${status.cls}`}>{status.text}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-2 tabular-nums">
        <span className="text-2xl font-semibold text-[#f1f5ff]">
          {valueMs === null ? '—' : `${valueMs} ms`}
        </span>
        <span className="text-[11px] text-[#7e94bb]">Target: {targetLabel}</span>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-[#7e94bb]">{note}</p>
    </div>
  );
}

export function VoiceDiagnosticsView({
  connected,
  activeModel,
  voiceMetrics,
  restMetrics,
  wakeSupported,
  wakeActive,
  wakeMode,
  wakeVoiceState,
  wakeBrowserNote,
  lastWakeLatencyMs,
  lastEndOfSpeechMs,
  lastHeard,
  wakeError,
  bargeInEnabled,
  echoCancellation,
  noiseSuppression,
  onStartLive,
  onStopLive,
  onInterrupt,
  onPingLive,
  onResetMetrics,
  onToggleWakeStandby,
}: VoiceDiagnosticsViewProps) {
  const [micTesting, setMicTesting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopMicTest = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    setMicTesting(false);
    setMicLevel(0);
  };

  const startMicTest = async () => {
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone API is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation,
          noiseSuppression,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      setMicTesting(true);
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        setMicLevel(Math.min(100, Math.round(rms * 280)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (err) {
      setMicError(
        err instanceof Error
          ? err.name === 'NotAllowedError'
            ? 'Microphone permission denied. Allow access in browser settings.'
            : err.message
          : 'Could not open microphone.'
      );
      stopMicTest();
    }
  };

  useEffect(() => {
    return () => {
      stopMicTest();
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#f1f5ff]">Voice Diagnostics</h2>
          <p className="mt-1 text-sm text-[#7e94bb]">
            Real measured latency across wake detection, end-of-speech, streaming live voice, cached TTS, and interruption.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={connected ? onStopLive : onStartLive}
            className={`whitespace-nowrap shrink-0 inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              connected
                ? 'border border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
            }`}
          >
            {connected ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            {connected ? 'Stop Live Voice' : 'Start Live Voice'}
          </button>
          {onPingLive && (
            <button
              type="button"
              onClick={onPingLive}
              disabled={!connected}
              className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-blue-400/20 bg-[#0a1126] px-3 py-2 text-xs font-medium text-[#b7c7e8] hover:border-cyan-400/40 hover:text-white disabled:opacity-40"
            >
              <Activity className="h-3.5 w-3.5" />
              Ping WS
            </button>
          )}
          <button
            type="button"
            onClick={onInterrupt}
            disabled={!connected}
            className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-blue-400/20 bg-[#0a1126] px-3 py-2 text-xs font-medium text-[#b7c7e8] hover:border-cyan-400/40 hover:text-white disabled:opacity-40"
          >
            <VolumeX className="h-3.5 w-3.5" />
            Test Interrupt
          </button>
          {onResetMetrics && (
            <button
              type="button"
              onClick={onResetMetrics}
              className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-blue-400/20 bg-[#0a1126] px-3 py-2 text-xs font-medium text-[#b7c7e8] hover:border-cyan-400/40 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Measured Latency Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <MetricRow
          label="Wake-Word Detection"
          valueMs={lastWakeLatencyMs}
          targetLabel="100–300 ms"
          targetMaxMs={300}
          note="Time from first interim wake phrase match to activation trigger (browser tab visible)."
        />
        <MetricRow
          label="End-of-Speech Detection"
          valueMs={lastEndOfSpeechMs}
          targetLabel="300–700 ms"
          targetMaxMs={700}
          note="Speech segment capture window measured by Web Speech recognition."
        />
        <MetricRow
          label="Live Voice Connect"
          valueMs={voiceMetrics.wsConnectMs}
          targetLabel="< 1200 ms"
          targetMaxMs={1200}
          note={`WebSocket handshake (${activeModel}). WS Ping RTT: ${
            voiceMetrics.wsRttMs === null ? '—' : `${voiceMetrics.wsRttMs} ms`
          }.`}
        />
        <MetricRow
          label="Model First-Token"
          valueMs={voiceMetrics.firstTokenMs}
          targetLabel="500–1500 ms"
          targetMaxMs={1500}
          note="Time from your spoken or typed turn to the first streamed text token."
        />
        <MetricRow
          label="Voice First-Audio"
          valueMs={voiceMetrics.firstAudioMs}
          targetLabel="1000–2000 ms"
          targetMaxMs={2000}
          note="Time until the first playable 24 kHz live audio chunk arrives."
        />
        <MetricRow
          label="Total Response Turn"
          valueMs={voiceMetrics.totalResponseMs}
          targetLabel="< 4000 ms"
          targetMaxMs={4000}
          note={`Live turns: ${voiceMetrics.turnCount}. Last interrupt stop: ${
            voiceMetrics.lastInterruptMs === null ? '—' : `${voiceMetrics.lastInterruptMs} ms`
          }.`}
        />
        <MetricRow
          label="REST Command API"
          valueMs={restMetrics?.commandMs ?? null}
          targetLabel="< 1500 ms"
          targetMaxMs={1500}
          note="Fallback non-live text/command round-trip latency to /api/agent/command."
        />
        <MetricRow
          label="REST TTS First-Audio"
          valueMs={restMetrics?.ttsFirstAudioMs ?? null}
          targetLabel="< 2000 ms"
          targetMaxMs={2000}
          note={`Chunk-1 /api/agent/tts latency${
            restMetrics?.ttsFirstAudioMs !== null && restMetrics?.ttsFirstAudioMs !== undefined
              ? restMetrics.ttsCached
                ? ' (cache hit).'
                : ' (fresh synthesis).'
              : ' (short phrases cached in memory).'
          }`}
        />
        <MetricRow
          label="WebSocket Ping RTT"
          valueMs={voiceMetrics.wsRttMs}
          targetLabel="< 150 ms"
          targetMaxMs={150}
          note="Round-trip control message latency between browser and /api/live-ws proxy."
        />
      </div>

      {/* Live Mic Test & Wake-Word Status */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-blue-400/15 bg-[#0a1126]/75 p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#f1f5ff]">
              <Activity className="h-4 w-4 text-cyan-400" />
              Microphone Signal Check
            </div>
            <button
              type="button"
              onClick={micTesting ? stopMicTest : () => void startMicTest()}
              className="whitespace-nowrap shrink-0 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
            >
              {micTesting ? 'Stop Mic Test' : 'Test Microphone'}
            </button>
          </div>
          <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-900">
            <div
              className="h-full origin-left bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 transition-transform duration-75"
              style={{ transform: `scaleX(${micLevel / 100})` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-[#7e94bb] tabular-nums">
            <span>Input level: {micLevel}%</span>
            <span>
              EC: {echoCancellation ? 'On' : 'Off'} · NS: {noiseSuppression ? 'On' : 'Off'} · Barge-in:{' '}
              {bargeInEnabled ? 'On' : 'Off'}
            </span>
          </div>
          {micError && (
            <p className="mt-3 flex items-start gap-1.5 text-xs text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{micError}</span>
            </p>
          )}
          <p className="mt-3 text-[11px] text-[#7e94bb]">
            Mic audio stays local inside your browser during this test and is never uploaded.
          </p>
        </div>

        <div className="rounded-2xl border border-blue-400/15 bg-[#0a1126]/75 p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#f1f5ff]">
              <Zap className="h-4 w-4 text-purple-400" />
              Browser Wake-Word Honesty Check
            </div>
            <button
              type="button"
              onClick={onToggleWakeStandby}
              disabled={!wakeSupported}
              className="whitespace-nowrap shrink-0 rounded-lg border border-blue-400/25 bg-[#0f172a] px-3 py-1.5 text-xs font-medium text-[#e2e8f0] hover:border-cyan-400/40 disabled:opacity-40"
            >
              {wakeActive ? 'Stop Standby' : 'Start Tab Standby'}
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-slate-900/60 p-2.5">
              <div className="text-[11px] text-[#7e94bb]">Mode / State</div>
              <div className="mt-0.5 font-medium text-[#f1f5ff]">
                {wakeMode} · {wakeVoiceState}
              </div>
            </div>
            <div className="rounded-lg bg-slate-900/60 p-2.5">
              <div className="text-[11px] text-[#7e94bb]">Web Speech API</div>
              <div className="mt-0.5 font-medium text-[#f1f5ff]">
                {wakeSupported ? 'Available (visible tab)' : 'Unsupported browser'}
              </div>
            </div>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-[#7e94bb]">{wakeBrowserNote}</p>
          {lastHeard && (
            <p className="mt-2 truncate text-[11px] text-cyan-200/90">
              Last heard: <span className="font-mono">{lastHeard}</span>
            </p>
          )}
          {wakeError && (
            <p className="mt-2 text-[11px] text-amber-300">{wakeError}</p>
          )}
          <div className="mt-3 flex items-start gap-1.5 border-t border-blue-400/10 pt-3 text-[11px] text-[#7e94bb]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>
              True OS-level background wake word requires the Windows Desktop Companion (local mic capture with explicit opt-in). Browsers restrict background wake listening.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
