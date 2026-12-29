'use client';

import { motion } from 'motion/react';
import { getDrawingStrokes, type AllowedShape, type DrawingStroke } from '@/lib/agent-types';

interface DrawingPreviewProps {
  shape?: AllowedShape;
  customStrokes?: DrawingStroke[];
  title?: string;
  animate?: boolean;
}

export function DrawingPreview({
  shape = 'house_scene',
  customStrokes,
  title,
  animate = true,
}: DrawingPreviewProps) {
  const strokes = customStrokes && customStrokes.length > 0 ? customStrokes : getDrawingStrokes(shape);
  const label = title || shape.replace('_', ' ');

  return (
    <div className="w-full rounded-xl overflow-hidden border border-[#1E335A] bg-white">
      <svg
        viewBox="0 0 1000 600"
        className="w-full h-auto block aspect-[5/3]"
        role="img"
        aria-label={`Exact preview of ${label} drawing for Microsoft Paint`}
      >
        <defs>
          <pattern id="paint-grid" width="50" height="50" patternUnits="userSpaceOnUse">
            <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#E2E8F0" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="1000" height="600" fill="url(#paint-grid)" />

        {strokes.map((stroke, idx) => {
          const d = stroke.points
            .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`)
            .join(' ');
          return animate ? (
            <motion.path
              key={`${label}-${stroke.label}-${idx}`}
              d={d}
              fill="none"
              stroke={stroke.color}
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0, opacity: 0.2 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{
                duration: 0.55,
                delay: idx * 0.12,
                ease: 'easeInOut',
              }}
            />
          ) : (
            <path
              key={`${label}-${stroke.label}-${idx}`}
              d={d}
              fill="none"
              stroke={stroke.color}
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </svg>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#081226] border-t border-[#1E335A] text-xs text-[#9BB0D6]">
        <span>MS Paint exact preview: {label}</span>
        <span className="font-mono tabular-nums">{strokes.length} approved strokes</span>
      </div>
    </div>
  );
}
