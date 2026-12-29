'use client';

import React, { useEffect, useRef } from 'react';

export interface ZevaVoiceVisualizerProps {
  /** Real amplitude ref (0..1) from microphone or speech playback. */
  levelRef: React.MutableRefObject<number>;
  active: boolean;
  color: string;
  secondaryColor?: string;
  bars?: number;
  height?: number;
  reducedMotion?: boolean;
  className?: string;
}

export function ZevaVoiceVisualizer({
  levelRef,
  active,
  color,
  secondaryColor = '#A855F7',
  bars = 24,
  height = 36,
  reducedMotion = false,
  className = '',
}: ZevaVoiceVisualizerProps) {
  const barRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    let rafId = 0;
    let phase = 0;

    const tick = () => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const rawLevel = Math.max(0, Math.min(1, levelRef.current || 0));
      phase += active ? 0.14 : 0.03;

      for (let i = 0; i < bars; i += 1) {
        const el = barRefs.current[i];
        if (!el) continue;
        const centerDist = Math.abs(i - (bars - 1) / 2) / (bars / 2);
        const envelope = Math.max(0.22, 1 - centerDist * 0.72);
        const wave = reducedMotion ? 1 : 0.72 + Math.sin(phase + i * 0.55) * 0.28;
        const ratio = active
          ? Math.max(0.16, Math.min(1, (0.14 + rawLevel * 1.15) * envelope * wave))
          : 0.16 + (reducedMotion ? 0 : Math.sin(phase + i * 0.45) * 0.05 * envelope);
        el.style.transform = `scaleY(${ratio.toFixed(3)})`;
        el.style.opacity = active ? String(0.55 + ratio * 0.45) : '0.35';
      }

      if (active || !reducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [active, bars, levelRef, reducedMotion]);

  return (
    <div
      className={`flex items-center justify-center gap-1 ${className}`}
      style={{ height }}
      aria-hidden="true"
    >
      {Array.from({ length: bars }).map((_, idx) => {
        const mix = idx / Math.max(1, bars - 1);
        const bg = mix > 0.55 ? secondaryColor : color;
        return (
          <div
            key={idx}
            ref={(node) => {
              barRefs.current[idx] = node;
            }}
            className="w-1 rounded-full origin-center will-change-transform"
            style={{
              height: '100%',
              backgroundColor: bg,
              transform: 'scaleY(0.16)',
              opacity: 0.35,
            }}
          />
        );
      })}
    </div>
  );
}
