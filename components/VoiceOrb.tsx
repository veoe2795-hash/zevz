'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Bot } from 'lucide-react';
import type { AgentState } from '@/lib/agent-types';

interface VoiceOrbProps {
  state: AgentState;
  audioLevelRef: MutableRefObject<number>;
  outputLevelRef: MutableRefObject<number>;
  muted?: boolean;
  labelOverride?: string;
}

const STATE_META: Record<AgentState, { label: string; colorClass: string; stroke: string }> = {
  offline: { label: 'Offline', colorClass: 'text-[#8FA3C8]', stroke: '#334B7A' },
  connecting: { label: 'Connecting', colorClass: 'text-sky-300', stroke: '#38BDF8' },
  idle: { label: 'Ready', colorClass: 'text-[#CFE0FF]', stroke: '#2563EB' },
  listening: { label: 'Listening', colorClass: 'text-sky-400', stroke: '#38BDF8' },
  thinking: { label: 'Thinking', colorClass: 'text-blue-300', stroke: '#60A5FA' },
  working: { label: 'Working', colorClass: 'text-cyan-300', stroke: '#22D3EE' },
  speaking: { label: 'Speaking', colorClass: 'text-emerald-400', stroke: '#34D399' },
  interrupted: { label: 'Interrupted', colorClass: 'text-amber-300', stroke: '#F59E0B' },
  paused: { label: 'Paused', colorClass: 'text-amber-300', stroke: '#D97706' },
  stopped: { label: 'Emergency Stop', colorClass: 'text-red-400', stroke: '#DC2626' },
};

export function VoiceOrb({
  state,
  audioLevelRef,
  outputLevelRef,
  muted,
  labelOverride,
}: VoiceOrbProps) {
  const [imgError, setImgError] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<AgentState>(state);
  const mutedRef = useRef<boolean>(Boolean(muted));

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    mutedRef.current = Boolean(muted);
  }, [muted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    let smoothLevel = 0;

    const render = () => {
      phase += 0.055;
      const curState = stateRef.current;
      const meta = STATE_META[curState];
      const rawLevel =
        curState === 'speaking'
          ? Math.max(outputLevelRef.current, 0.2)
          : curState === 'listening' && !mutedRef.current
          ? audioLevelRef.current
          : curState === 'thinking' || curState === 'working'
          ? 0.28
          : curState === 'connecting'
          ? 0.18
          : 0.03;

      smoothLevel += (rawLevel - smoothLevel) * 0.2;

      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;

      ctx.clearRect(0, 0, w, h);

      const grad = ctx.createRadialGradient(cx, cy, 48, cx, cy, 128 + smoothLevel * 18);
      grad.addColorStop(0, `${meta.stroke}44`);
      grad.addColorStop(0.55, `${meta.stroke}14`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 140, 0, Math.PI * 2);
      ctx.fill();

      const bars = 64;
      const baseRadius = 86 + smoothLevel * 8;
      ctx.strokeStyle = meta.stroke;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';

      for (let i = 0; i < bars; i++) {
        const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
        const harmonic =
          Math.sin(i * 0.45 + phase * (curState === 'thinking' || curState === 'working' ? 2.4 : 1.4)) * 0.5 + 0.5;
        const secondary = Math.cos(i * 0.9 - phase * 1.1) * 0.5 + 0.5;
        const barLen =
          curState === 'offline' || curState === 'stopped' || curState === 'paused'
            ? 3
            : 4 + (harmonic * 0.65 + secondary * 0.35) * (10 + smoothLevel * 34);

        const x1 = cx + Math.cos(angle) * baseRadius;
        const y1 = cy + Math.sin(angle) * baseRadius;
        const x2 = cx + Math.cos(angle) * (baseRadius + barLen);
        const y2 = cy + Math.sin(angle) * (baseRadius + barLen);

        ctx.globalAlpha =
          curState === 'offline' || curState === 'stopped' || curState === 'paused'
            ? 0.35
            : 0.45 + harmonic * 0.55;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      ctx.strokeStyle = `${meta.stroke}55`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius - 6, 0, Math.PI * 2);
      ctx.stroke();

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [audioLevelRef, outputLevelRef]);

  const meta = STATE_META[state];
  const displayLabel =
    muted && state === 'listening' ? `${labelOverride || meta.label} (Muted)` : labelOverride || meta.label;

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex items-center justify-center w-[280px] h-[280px] sm:w-[300px] sm:h-[300px]">
        <canvas
          ref={canvasRef}
          width={300}
          height={300}
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        />

        <div
          className={`relative w-[156px] h-[156px] rounded-full overflow-hidden border bg-[#060E1F] shadow-2xl transition-all duration-300 ${
            state === 'speaking'
              ? 'border-emerald-400/80 shadow-emerald-500/25'
              : state === 'listening' || state === 'working'
              ? 'border-sky-400/80 shadow-sky-500/30'
              : state === 'interrupted' || state === 'paused'
              ? 'border-amber-400/80 shadow-amber-500/25'
              : state === 'stopped'
              ? 'border-red-500/80 shadow-red-600/25'
              : 'border-blue-500/45 shadow-blue-900/50'
          }`}
        >
          {!imgError ? (
            <Image
              src="/images/ai_robot_avatar.jpg"
              alt="My AI Agent animated orb avatar"
              fill
              sizes="156px"
              priority
              referrerPolicy="no-referrer"
              className={`object-cover transition-all duration-300 ${
                state === 'stopped' || state === 'offline' || state === 'paused'
                  ? 'opacity-75 grayscale-[30%]'
                  : ''
              }`}
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="flex items-center justify-center w-full h-full">
              <Bot className="w-16 h-16 text-sky-400" strokeWidth={1.5} />
            </div>
          )}
        </div>
      </div>

      <div className={`mt-1 flex items-center gap-2 text-sm font-medium ${meta.colorClass}`}>
        {state === 'listening' && !muted && (
          <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" aria-hidden="true" />
        )}
        <span>{displayLabel}</span>
      </div>
    </div>
  );
}
