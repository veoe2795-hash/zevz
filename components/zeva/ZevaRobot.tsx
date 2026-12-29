'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ZevaFace } from './ZevaFace';
import { resolveZevaExpression } from './ZevaExpression';
import { DEFAULT_ZEVA_CONFIG, type ZevaRobotConfig, type ZevaState } from '@/lib/zeva-spec';
import type { ZevaActivityId } from '@/lib/zeva-emotion';
import { ZEVA_ACTIVITIES } from './ZevaActivityEngine';

export interface ZevaRobotProps {
  state: ZevaState;
  config?: ZevaRobotConfig;
  /** Optional user-triggered trick/activity animation id. */
  activity?: ZevaActivityId | null;
  /** Real audio output amplitude ref (0..1) for approximate lip-sync while speaking. */
  audioLevelRef?: React.MutableRefObject<number>;
  /** Explicit pixel diameter base (scaled by config.size if applyConfigSize is true). */
  sizePx?: number;
  applyConfigSize?: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
  ariaLabel?: string;
  interactive?: boolean;
  className?: string;
}

function getHandOffsets(pose: string, t: number): { lx: number; ly: number; lr: number; rx: number; ry: number; rr: number } {
  const s = Math.sin(t);
  switch (pose) {
    case 'wave':
      return { lx: 0, ly: 6 + s * 2, lr: -10, rx: 14, ry: -34 + Math.sin(t * 3.8) * 6, rr: -28 + Math.sin(t * 3.8) * 22 };
    case 'cheer':
      return { lx: -10, ly: -32 + Math.abs(s) * -6, lr: 24, rx: 10, ry: -32 + Math.abs(s) * -6, rr: -24 };
    case 'cup_ear':
      return { lx: -6, ly: -12, lr: 18, rx: 6, ry: -12, rr: -18 };
    case 'chin':
      return { lx: -2, ly: 8, lr: -6, rx: -22, ry: -22, rr: 22 };
    case 'heart':
      return { lx: 18, ly: -10, lr: -16, rx: -18, ry: -10, rr: 16 };
    case 'gesture':
      return { lx: -8, ly: -4 + s * 8, lr: 14 + s * 10, rx: 8, ry: -4 - s * 8, rr: -14 + s * 10 };
    case 'typing':
      return { lx: 10, ly: 6 + Math.sin(t * 4) * 3, lr: -12, rx: -10, ry: 6 + Math.cos(t * 4) * 3, rr: 12 };
    case 'draw':
      return { lx: -4, ly: 6, lr: 0, rx: 8 + Math.cos(t * 2.5) * 8, ry: -14 + Math.sin(t * 2.5) * 6, rr: -22 };
    case 'scan':
      return { lx: -10, ly: -10 + s * 4, lr: 12, rx: 10, ry: -10 - s * 4, rr: -12 };
    case 'open_wide':
      return { lx: -16, ly: -18, lr: 30, rx: 16, ry: -18, rr: -30 };
    case 'tucked':
      return { lx: 16, ly: 10, lr: -16, rx: -16, ry: 10, rr: 16 };
    default:
      return { lx: 0, ly: s * 3.5, lr: -4, rx: 0, ry: -s * 3.5, rr: 4 };
  }
}

export function ZevaRobot({
  state,
  config = DEFAULT_ZEVA_CONFIG,
  activity = null,
  audioLevelRef,
  sizePx = 220,
  applyConfigSize = false,
  onClick,
  onDoubleClick,
  ariaLabel,
  interactive = true,
  className = '',
}: ZevaRobotProps) {
  const uid = useId().replace(/:/g, '');
  const glowFilterId = `zevaGlow-${uid}`;
  const containerRef = useRef<HTMLDivElement | null>(null);

  const expression = useMemo(() => resolveZevaExpression(state, config), [state, config]);
  const isSpeaking = state === 'SPEAKING';

  const [blinkProgress, setBlinkProgress] = useState(0);
  const [speechAmplitude, setSpeechAmplitude] = useState(0);
  const [pointerOffset, setPointerOffset] = useState<[number, number]>([0, 0]);
  const [animTime, setAnimTime] = useState(0);

  // Subtle natural blinking loop (paused when hidden, sleeping, or reducedMotion)
  useEffect(() => {
    const interval = expression.spec.blinkIntervalMs;
    if (!interval || config.reducedMotion || config.quality === 'low') {
      const reset = window.setTimeout(() => setBlinkProgress(0), 0);
      return () => window.clearTimeout(reset);
    }

    let cancelled = false;
    let blinkTimeout: number | null = null;
    let openTimeout: number | null = null;

    const scheduleBlink = () => {
      const jitter = (Math.random() - 0.5) * 1400;
      blinkTimeout = window.setTimeout(() => {
        if (cancelled || document.hidden) {
          scheduleBlink();
          return;
        }
        setBlinkProgress(1);
        openTimeout = window.setTimeout(() => {
          if (!cancelled) setBlinkProgress(0);
          scheduleBlink();
        }, 125);
      }, Math.max(1200, interval + jitter));
    };

    scheduleBlink();
    return () => {
      cancelled = true;
      if (blinkTimeout) window.clearTimeout(blinkTimeout);
      if (openTimeout) window.clearTimeout(openTimeout);
    };
  }, [expression.spec.blinkIntervalMs, config.reducedMotion, config.quality]);

  // Real audio-driven amplitude sampling for mouth lip-sync (silent = 0, never random!)
  useEffect(() => {
    if (!isSpeaking || !audioLevelRef) {
      const reset = window.setTimeout(() => setSpeechAmplitude(0), 0);
      return () => window.clearTimeout(reset);
    }
    let rafId = 0;
    let lastPush = 0;
    const sample = (ts: number) => {
      if (!document.hidden && ts - lastPush > 45) {
        const val = Math.max(0, Math.min(1, audioLevelRef.current || 0));
        setSpeechAmplitude(val);
        lastPush = ts;
      }
      rafId = window.requestAnimationFrame(sample);
    };
    rafId = window.requestAnimationFrame(sample);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isSpeaking, audioLevelRef]);

  // Gentle hand & gaze animation clock (low frequency for battery efficiency)
  useEffect(() => {
    if (config.reducedMotion || config.quality === 'low') {
      return undefined;
    }
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        setAnimTime((prev) => prev + 0.18);
      }
    }, 90);
    return () => window.clearInterval(timer);
  }, [config.reducedMotion, config.quality]);

  // Optional gentle pointer tracking for pupils
  useEffect(() => {
    if (!config.pointerTracking || config.reducedMotion) {
      const reset = window.setTimeout(() => setPointerOffset([0, 0]), 0);
      return () => window.clearTimeout(reset);
    }
    const onMove = (e: PointerEvent) => {
      const el = containerRef.current;
      if (!el || document.hidden) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (e.clientX - cx) / Math.max(180, window.innerWidth * 0.4);
      const dy = (e.clientY - cy) / Math.max(180, window.innerHeight * 0.4);
      setPointerOffset([Math.max(-0.7, Math.min(0.7, dx)), Math.max(-0.55, Math.min(0.55, dy))]);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [config.pointerTracking, config.reducedMotion]);

  const finalSize = Math.round(applyConfigSize ? sizePx * config.size : sizePx);
  const usePointer = state === 'IDLE' || state === 'LISTENING' || state === 'SPEAKING' || state === 'WAITING';
  const scanX = state === 'SEARCHING' && !config.reducedMotion ? Math.sin(animTime * 2.2) * 0.55 : 0;
  const pupilX = Math.max(
    -1,
    Math.min(1, expression.spec.pupilOffset[0] + (usePointer ? pointerOffset[0] * 0.65 : 0) + scanX)
  );
  const pupilY = Math.max(
    -1,
    Math.min(1, expression.spec.pupilOffset[1] + (usePointer ? pointerOffset[1] * 0.55 : 0))
  );

  const hands = getHandOffsets(expression.spec.handPose, animTime);
  const bob = expression.bodyBobPx;
  const periodSec = Math.max(0.6, expression.spec.bodyBobPeriodMs / 1000);
  const showGlowFilter = config.quality === 'high' && !config.disableFlashing;

  return (
    <div
      ref={containerRef}
      role={interactive ? 'button' : 'img'}
      tabIndex={interactive ? 0 : -1}
      aria-label={ariaLabel || `ZEVA AI robot — ${expression.spec.label}`}
      onClick={interactive ? onClick : undefined}
      onDoubleClick={interactive ? onDoubleClick : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
      className={`relative inline-flex items-center justify-center select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-full ${
        interactive ? 'cursor-pointer' : ''
      } ${className}`}
      style={{ width: finalSize, height: finalSize }}
    >
      {/* Ambient neon aura */}
      <div
        className="pointer-events-none absolute inset-[10%] rounded-full transition-colors duration-500"
        style={{
          background: `radial-gradient(circle, ${expression.glowColor}55 0%, ${expression.accentSecondary}24 45%, transparent 72%)`,
          opacity: Math.max(0.18, Math.min(0.95, expression.glowStrength)),
          filter: config.quality === 'low' ? undefined : 'blur(18px)',
        }}
      />

      {/* Subtle sleeping ZZZ indicator */}
      {state === 'SLEEPING' && (
        <motion.div
          animate={config.reducedMotion ? {} : { y: [-2, -10, -2], opacity: [0.45, 0.9, 0.45] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute top-[6%] right-[12%] font-mono text-xs font-semibold tracking-widest text-slate-300"
        >
          zZz
        </motion.div>
      )}

      {/* Animated floating character body */}
      <motion.div
        key={activity || 'base'}
        animate={
          config.reducedMotion
            ? { y: 0, rotate: expression.headTiltDeg * 0.25 }
            : activity && ZEVA_ACTIVITIES[activity]
            ? ZEVA_ACTIVITIES[activity].animate
            : bob === 0
            ? { y: 0, rotate: expression.headTiltDeg * 0.25 }
            : {
                y: [0, -bob, 0],
                rotate: [expression.headTiltDeg * 0.15, -expression.headTiltDeg * 0.1, expression.headTiltDeg * 0.15],
              }
        }
        transition={
          activity && ZEVA_ACTIVITIES[activity] && !config.reducedMotion
            ? {
                duration: Math.max(0.8, (ZEVA_ACTIVITIES[activity].durationMs || 1800) / (ZEVA_ACTIVITIES[activity].repeat + 1) / 1000),
                repeat: ZEVA_ACTIVITIES[activity].repeat,
                ease: 'easeInOut',
              }
            : {
                duration: periodSec,
                repeat: config.reducedMotion || bob === 0 ? 0 : Infinity,
                ease: 'easeInOut',
              }
        }
        className="relative w-full h-full"
      >
        <svg viewBox="0 0 200 220" className="w-full h-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={`zevaShell-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="52%" stopColor="#E4ECFF" />
              <stop offset="100%" stopColor="#9EB2DC" />
            </linearGradient>
            <linearGradient id={`zevaPod-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={expression.accentPrimary} />
              <stop offset="100%" stopColor={expression.accentSecondary} />
            </linearGradient>
            <linearGradient id="zevaVisorGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#0D1935" />
              <stop offset="55%" stopColor="#060B18" />
              <stop offset="100%" stopColor="#0E1730" />
            </linearGradient>
            {showGlowFilter && (
              <filter id={glowFilterId} x="-35%" y="-35%" width="170%" height="170%">
                <feGaussianBlur stdDeviation="2.6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            )}
          </defs>

          {/* Ground hovering shadow */}
          <ellipse cx="100" cy="208" rx="34" ry="5.5" fill={expression.glowColor} opacity="0.22" />

          {/* Floating body torso */}
          <g transform="translate(0, 2)">
            <path
              d="M 68 158 C 68 148, 132 148, 132 158 L 125 186 C 122 197, 78 197, 75 186 Z"
              fill={`url(#zevaShell-${uid})`}
              stroke="#C7D7F5"
              strokeWidth="1.5"
            />
            {/* Neck ring accent */}
            <ellipse cx="100" cy="153" rx="22" ry="4.5" fill="#132242" />
            <ellipse cx="100" cy="153" rx="14" ry="2.2" fill={expression.glowColor} opacity="0.85" />
            {/* Chest core emblem */}
            <circle cx="100" cy="172" r="9.5" fill="#0B1329" stroke={expression.accentPrimary} strokeWidth="2" />
            <circle cx="100" cy="172" r="4.8" fill={expression.glowColor} opacity="0.92" />
            <circle cx="98.2" cy="170.2" r="1.5" fill="#FFFFFF" opacity="0.9" />
          </g>

          {/* Floating left hand */}
          <g transform={`translate(${44 + hands.lx}, ${170 + hands.ly}) rotate(${hands.lr})`}>
            <ellipse cx="0" cy="0" rx="10.5" ry="12.5" fill={`url(#zevaShell-${uid})`} stroke="#C7D7F5" strokeWidth="1.2" />
            <ellipse cx="0" cy="2" rx="4.2" ry="5.2" fill={expression.glowColor} opacity="0.4" />
          </g>

          {/* Floating right hand */}
          <g transform={`translate(${156 + hands.rx}, ${170 + hands.ry}) rotate(${hands.rr})`}>
            <ellipse cx="0" cy="0" rx="10.5" ry="12.5" fill={`url(#zevaShell-${uid})`} stroke="#C7D7F5" strokeWidth="1.2" />
            <ellipse cx="0" cy="2" rx="4.2" ry="5.2" fill={expression.glowColor} opacity="0.4" />
          </g>

          {/* Tilting cute robot head group */}
          <g
            transform={`rotate(${expression.headTiltDeg}, 100, 102)`}
            style={{ transition: `transform ${expression.spec.transitionMs}ms ease-out` }}
          >
            {/* Futuristic curved side-ear antennae (feminine silhouette) */}
            <path d="M 48 52 Q 38 22 58 24" fill="none" stroke={`url(#zevaShell-${uid})`} strokeWidth="6" strokeLinecap="round" />
            <circle cx="58" cy="24" r="5" fill={expression.glowColor} />
            <path d="M 152 52 Q 162 22 142 24" fill="none" stroke={`url(#zevaShell-${uid})`} strokeWidth="6" strokeLinecap="round" />
            <circle cx="142" cy="24" r="5" fill={expression.accentSecondary} />

            {/* Side neon headphone pods */}
            <rect x="19" y="80" width="16" height="44" rx="8" fill="#101B36" stroke={expression.accentPrimary} strokeWidth="2" />
            <rect x="23" y="92" width="4" height="20" rx="2" fill={`url(#zevaPod-${uid})`} />
            <rect x="165" y="80" width="16" height="44" rx="8" fill="#101B36" stroke={expression.accentSecondary} strokeWidth="2" />
            <rect x="173" y="92" width="4" height="20" rx="2" fill={`url(#zevaPod-${uid})`} />

            {/* Rounded smooth futuristic head shell */}
            <rect
              x="29"
              y="44"
              width="142"
              height="112"
              rx="52"
              fill={`url(#zevaShell-${uid})`}
              stroke="#DCE6FF"
              strokeWidth="2"
            />
            {/* Forehead tiny crown gem */}
            <path d="M 100 47 L 105 53 L 100 57 L 95 53 Z" fill={expression.glowColor} opacity="0.92" />

            {/* Head top subtle gloss */}
            <ellipse cx="100" cy="52" rx="36" ry="5" fill="#FFFFFF" opacity="0.55" />

            {/* Expressive face visor, eyes, eyebrows, cheeks & mouth */}
            <ZevaFace
              expression={expression}
              pupilX={pupilX}
              pupilY={pupilY}
              blinkProgress={blinkProgress}
              speechAmplitude={speechAmplitude}
              isSpeaking={isSpeaking}
              expressionScale={config.expressionIntensity}
              glowFilterId={showGlowFilter ? glowFilterId : undefined}
            />
          </g>
        </svg>
      </motion.div>
    </div>
  );
}
