'use client';

import React from 'react';

export interface ZevaMouthProps {
  mouthShape: string;
  color: string;
  /** Real audio amplitude from Web Audio analyser (0.0 to 1.0). Never randomly animated when silent! */
  speechAmplitude: number;
  isSpeaking: boolean;
  glowFilter?: string;
}

export function ZevaMouth({
  mouthShape,
  color,
  speechAmplitude,
  isSpeaking,
  glowFilter,
}: ZevaMouthProps) {
  const cx = 100;
  const cy = 132;
  const amp = Math.max(0, Math.min(1, speechAmplitude));

  // Audio-driven approximate lip-sync during active speech only
  if (mouthShape === 'talking' || isSpeaking) {
    const openHeight = amp > 0.04 ? 4 + amp * 13 : 2.5;
    const width = 11 + amp * 7;
    if (amp <= 0.04) {
      return (
        <path
          d={`M ${cx - 11} ${cy} Q ${cx} ${cy + 7} ${cx + 11} ${cy}`}
          fill="none"
          stroke={color}
          strokeWidth="3.2"
          strokeLinecap="round"
          filter={glowFilter}
        />
      );
    }
    return (
      <g filter={glowFilter}>
        <ellipse
          cx={cx}
          cy={cy + 2}
          rx={width}
          ry={openHeight}
          fill="#0B1630"
          stroke={color}
          strokeWidth="2.8"
        />
        <ellipse
          cx={cx}
          cy={cy + 2 + openHeight * 0.35}
          rx={width * 0.52}
          ry={Math.max(1.5, openHeight * 0.36)}
          fill="#F472B6"
          opacity="0.72"
        />
      </g>
    );
  }

  if (mouthShape === 'big_smile') {
    return (
      <path
        d={`M ${cx - 16} ${cy - 1} Q ${cx} ${cy + 16} ${cx + 16} ${cy - 1}`}
        fill="none"
        stroke={color}
        strokeWidth="3.4"
        strokeLinecap="round"
        filter={glowFilter}
      />
    );
  }

  if (mouthShape === 'laugh' || mouthShape === 'open_smile') {
    return (
      <g filter={glowFilter}>
        <path
          d={`M ${cx - 15} ${cy - 2} Q ${cx} ${cy + 18} ${cx + 15} ${cy - 2} Z`}
          fill="#0B1630"
          stroke={color}
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d={`M ${cx - 8} ${cy + 5} Q ${cx} ${cy + 12} ${cx + 8} ${cy + 5}`}
          fill="#F472B6"
          opacity="0.75"
        />
      </g>
    );
  }

  if (mouthShape === 'surprised' || mouthShape === 'small_o') {
    const r = mouthShape === 'surprised' ? 8.2 : 5.2;
    return (
      <ellipse
        cx={cx}
        cy={cy + 2}
        rx={r * 0.85}
        ry={r}
        fill="#0B1630"
        stroke={color}
        strokeWidth="2.8"
        filter={glowFilter}
      />
    );
  }

  if (mouthShape === 'small_open') {
    return (
      <ellipse
        cx={cx}
        cy={cy + 2}
        rx={8}
        ry={5}
        fill="#0B1630"
        stroke={color}
        strokeWidth="2.8"
        filter={glowFilter}
      />
    );
  }

  if (mouthShape === 'sad') {
    return (
      <path
        d={`M ${cx - 11} ${cy + 6} Q ${cx} ${cy - 3} ${cx + 11} ${cy + 6}`}
        fill="none"
        stroke="#FB7185"
        strokeWidth="3"
        strokeLinecap="round"
      />
    );
  }

  if (mouthShape === 'wavy') {
    return (
      <path
        d={`M ${cx - 13} ${cy + 2} Q ${cx - 6} ${cy - 3} ${cx} ${cy + 2} T ${cx + 13} ${cy + 2}`}
        fill="none"
        stroke={color}
        strokeWidth="2.9"
        strokeLinecap="round"
        filter={glowFilter}
      />
    );
  }

  if (mouthShape === 'thinking' || mouthShape === 'concentrate' || mouthShape === 'determined') {
    return (
      <path
        d={`M ${cx - 9} ${cy + 2} Q ${cx + 2} ${cy + 2} ${cx + 10} ${cy - 1}`}
        fill="none"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
        filter={glowFilter}
      />
    );
  }

  if (mouthShape === 'sleep') {
    return (
      <circle
        cx={cx}
        cy={cy + 3}
        r={3.2}
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        opacity="0.7"
      />
    );
  }

  if (mouthShape === 'neutral' || mouthShape === 'attentive') {
    return (
      <path
        d={`M ${cx - 10} ${cy + 1} Q ${cx} ${cy + 5} ${cx + 10} ${cy + 1}`}
        fill="none"
        stroke={color}
        strokeWidth="2.9"
        strokeLinecap="round"
        filter={glowFilter}
      />
    );
  }

  // soft_smile & gentle_smile
  return (
    <path
      d={`M ${cx - 13} ${cy} Q ${cx} ${cy + 10} ${cx + 13} ${cy}`}
      fill="none"
      stroke={color}
      strokeWidth="3.2"
      strokeLinecap="round"
      filter={glowFilter}
    />
  );
}
