'use client';

import React from 'react';

export interface ZevaEyesProps {
  eyeShape: string;
  eyebrowShape: string;
  pupilX: number; // -1 to 1
  pupilY: number; // -1 to 1
  blinkProgress: number; // 0 = open, 1 = closed
  primaryColor: string;
  secondaryColor: string;
  glowFilter?: string;
  expressionScale?: number;
}

function renderEye(
  side: 'left' | 'right',
  cx: number,
  cy: number,
  shape: string,
  pupilX: number,
  pupilY: number,
  blink: number,
  primary: string,
  secondary: string,
  intensity: number
) {
  const closed = Math.max(0, Math.min(1, blink));
  const px = pupilX * 6 * intensity;
  const py = pupilY * 5 * intensity;

  if (shape === 'closed_sleep' || (closed >= 0.92 && shape !== 'error_x' && shape !== 'laugh_squeeze')) {
    return (
      <path
        key={side}
        d={`M ${cx - 16} ${cy + 2} Q ${cx} ${cy + 10} ${cx + 16} ${cy + 2}`}
        fill="none"
        stroke={primary}
        strokeWidth="4.2"
        strokeLinecap="round"
        opacity={shape === 'closed_sleep' ? 0.72 : 0.92}
      />
    );
  }

  if (shape === 'happy_curve') {
    return (
      <g key={side}>
        <path
          d={`M ${cx - 16} ${cy + 5} Q ${cx} ${cy - 14} ${cx + 16} ${cy + 5}`}
          fill="none"
          stroke={primary}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - 11} ${cy + 4} Q ${cx} ${cy - 9} ${cx + 11} ${cy + 4}`}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.7"
        />
      </g>
    );
  }

  if (shape === 'laugh_squeeze') {
    const dir = side === 'left' ? 1 : -1;
    return (
      <path
        key={side}
        d={`M ${cx - 13 * dir} ${cy - 8} L ${cx + 10 * dir} ${cy} L ${cx - 13 * dir} ${cy + 9}`}
        fill="none"
        stroke={primary}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }

  if (shape === 'error_x') {
    return (
      <g key={side} stroke="#FB7185" strokeWidth="4.8" strokeLinecap="round">
        <line x1={cx - 11} y1={cy - 11} x2={cx + 11} y2={cy + 11} />
        <line x1={cx + 11} y1={cy - 11} x2={cx - 11} y2={cy + 11} />
      </g>
    );
  }

  // Open expressive eye variants with independent pupils & smooth eyelids
  let rx = 15;
  let ry = 18;
  if (shape === 'wide' || shape === 'sparkle') {
    rx = 16.5;
    ry = 20.5;
  } else if (shape === 'attentive') {
    rx = 16;
    ry = 19;
  } else if (shape === 'focused' || shape === 'scanning') {
    rx = 16;
    ry = 13.5;
  } else if (shape === 'thinking') {
    rx = side === 'left' ? 15 : 13.5;
    ry = side === 'left' ? 15.5 : 13;
  } else if (shape === 'curious') {
    rx = side === 'right' ? 17 : 13.5;
    ry = side === 'right' ? 19.5 : 14;
  } else if (shape === 'confused') {
    rx = side === 'left' ? 17 : 13;
    ry = side === 'left' ? 18 : 11;
  } else if (shape === 'caring') {
    rx = 15.5;
    ry = 16.5;
  }

  const effectiveRy = Math.max(2.2, ry * (1 - closed * 0.88));
  const pupilR = shape === 'wide' ? 6.2 : shape === 'attentive' ? 7.6 : 6.8;

  return (
    <g key={side}>
      {/* Glowing iris shell */}
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={effectiveRy}
        fill="#0D1E3B"
        stroke={primary}
        strokeWidth="2.4"
      />
      <ellipse
        cx={cx + px * 0.65}
        cy={cy + py * 0.65}
        rx={Math.max(4, rx * 0.66)}
        ry={Math.max(1.8, effectiveRy * 0.72)}
        fill={secondary}
        opacity="0.35"
      />
      {/* Pupil */}
      {effectiveRy > 5 && (
        <circle
          cx={cx + px}
          cy={cy + py}
          r={Math.min(pupilR, effectiveRy - 1.5)}
          fill={primary}
        />
      )}
      {/* Sparkle / specular highlights */}
      {effectiveRy > 7 && (
        <>
          <circle
            cx={cx + px - 4.2}
            cy={cy + py - 4.8}
            r={shape === 'sparkle' ? 3.8 : 3.2}
            fill="#FFFFFF"
            opacity="0.95"
          />
          <circle
            cx={cx + px + 4.4}
            cy={cy + py + 4.2}
            r={1.7}
            fill="#FFFFFF"
            opacity="0.82"
          />
        </>
      )}
      {/* Soft curved sparkle star inside excited eyes */}
      {shape === 'sparkle' && effectiveRy > 9 && (
        <path
          d={`M ${cx + px} ${cy + py - 6.5} L ${cx + px + 1.8} ${cy + py - 1.8} L ${cx + px + 6.5} ${cy + py} L ${cx + px + 1.8} ${cy + py + 1.8} L ${cx + px} ${cy + py + 6.5} L ${cx + px - 1.8} ${cy + py + 1.8} L ${cx + px - 6.5} ${cy + py} L ${cx + px - 1.8} ${cy + py - 1.8} Z`}
          fill="#FFFFFF"
          opacity="0.9"
        />
      )}
      {/* Caring soft bottom eyelid sheen */}
      {shape === 'caring' && (
        <path
          d={`M ${cx - 12} ${cy + 11} Q ${cx} ${cy + 16} ${cx + 12} ${cy + 11}`}
          fill="none"
          stroke="#F472B6"
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.65"
        />
      )}
      {/* Top eyelid droop for sleepy/focused */}
      {closed > 0.08 && (
        <path
          d={`M ${cx - rx - 1} ${cy - ry + closed * ry * 1.4} Q ${cx} ${cy - ry - 4} ${cx + rx + 1} ${cy - ry + closed * ry * 1.4} L ${cx + rx + 1} ${cy - ry - 8} L ${cx - rx - 1} ${cy - ry - 8} Z`}
          fill="#060B18"
        />
      )}
    </g>
  );
}

function renderBrow(
  side: 'left' | 'right',
  cx: number,
  by: number,
  shape: string,
  color: string
) {
  const isLeft = side === 'left';
  let d = `M ${cx - 13} ${by} Q ${cx} ${by - 3} ${cx + 13} ${by}`;

  if (shape === 'raised' || shape === 'high') {
    const lift = shape === 'high' ? -9 : -5;
    d = `M ${cx - 14} ${by + lift} Q ${cx} ${by + lift - 7} ${cx + 14} ${by + lift}`;
  } else if (shape === 'slightly_raised') {
    d = `M ${cx - 13} ${by - 2} Q ${cx} ${by - 7} ${cx + 13} ${by - 2}`;
  } else if (shape === 'focused') {
    d = isLeft
      ? `M ${cx - 14} ${by - 2} L ${cx + 13} ${by + 5}`
      : `M ${cx - 13} ${by + 5} L ${cx + 14} ${by - 2}`;
  } else if (shape === 'soft_sad') {
    d = isLeft
      ? `M ${cx - 13} ${by + 4} Q ${cx} ${by - 3} ${cx + 12} ${by - 5}`
      : `M ${cx - 12} ${by - 5} Q ${cx} ${by - 3} ${cx + 13} ${by + 4}`;
  } else if (shape === 'curious') {
    d = isLeft
      ? `M ${cx - 13} ${by + 2} Q ${cx} ${by} ${cx + 13} ${by + 1}`
      : `M ${cx - 13} ${by - 3} Q ${cx} ${by - 10} ${cx + 13} ${by - 2}`;
  } else if (shape === 'asymmetric') {
    d = isLeft
      ? `M ${cx - 13} ${by - 5} Q ${cx} ${by - 10} ${cx + 13} ${by - 3}`
      : `M ${cx - 13} ${by + 4} L ${cx + 13} ${by + 1}`;
  } else if (shape === 'expressive') {
    d = `M ${cx - 13} ${by - 1} Q ${cx} ${by - 6} ${cx + 13} ${by - 1}`;
  }

  return (
    <path
      key={`brow-${side}`}
      d={d}
      fill="none"
      stroke={color}
      strokeWidth="2.8"
      strokeLinecap="round"
      opacity="0.88"
    />
  );
}

export function ZevaEyes({
  eyeShape,
  eyebrowShape,
  pupilX,
  pupilY,
  blinkProgress,
  primaryColor,
  secondaryColor,
  glowFilter,
  expressionScale = 1,
}: ZevaEyesProps) {
  return (
    <g filter={glowFilter}>
      {renderBrow('left', 70, 74, eyebrowShape, primaryColor)}
      {renderBrow('right', 130, 74, eyebrowShape, primaryColor)}
      {renderEye('left', 70, 102, eyeShape, pupilX, pupilY, blinkProgress, primaryColor, secondaryColor, expressionScale)}
      {renderEye('right', 130, 102, eyeShape, pupilX, pupilY, blinkProgress, primaryColor, secondaryColor, expressionScale)}
    </g>
  );
}
