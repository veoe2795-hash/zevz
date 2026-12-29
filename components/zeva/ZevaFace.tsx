'use client';

import React from 'react';
import { ZevaEyes } from './ZevaEyes';
import { ZevaMouth } from './ZevaMouth';
import type { ResolvedZevaExpression } from './ZevaExpression';

export interface ZevaFaceProps {
  expression: ResolvedZevaExpression;
  pupilX: number;
  pupilY: number;
  blinkProgress: number;
  speechAmplitude: number;
  isSpeaking: boolean;
  expressionScale?: number;
  glowFilterId?: string;
}

export function ZevaFace({
  expression,
  pupilX,
  pupilY,
  blinkProgress,
  speechAmplitude,
  isSpeaking,
  expressionScale = 1,
  glowFilterId,
}: ZevaFaceProps) {
  const glowFilter = glowFilterId ? `url(#${glowFilterId})` : undefined;

  return (
    <g>
      {/* Visor dark glass base */}
      <rect
        x="38"
        y="58"
        width="124"
        height="90"
        rx="40"
        fill="#050A17"
        stroke={expression.glowColor}
        strokeWidth="2.5"
        strokeOpacity={0.55 + expression.glowStrength * 0.4}
      />
      {/* Inner subtle visor bevel */}
      <rect
        x="43"
        y="63"
        width="114"
        height="80"
        rx="35"
        fill="url(#zevaVisorGrad)"
        opacity="0.96"
      />
      {/* Top glossy glass reflection */}
      <path
        d="M 60 71 Q 100 62 140 71 Q 130 82 100 79 Q 70 82 60 71 Z"
        fill="#FFFFFF"
        opacity="0.08"
      />

      {/* Soft cute cheek blushes */}
      {expression.blushOpacity > 0.05 && (
        <>
          <ellipse
            cx="59"
            cy="122"
            rx="10"
            ry="5.5"
            fill="#F472B6"
            opacity={expression.blushOpacity * 0.65}
          />
          <ellipse
            cx="141"
            cy="122"
            rx="10"
            ry="5.5"
            fill="#F472B6"
            opacity={expression.blushOpacity * 0.65}
          />
        </>
      )}

      {/* Expressive digital eyes */}
      <ZevaEyes
        eyeShape={expression.spec.eyeShape}
        eyebrowShape={expression.spec.eyebrowShape}
        pupilX={pupilX}
        pupilY={pupilY}
        blinkProgress={blinkProgress}
        primaryColor={expression.eyePrimary}
        secondaryColor={expression.eyeSecondary}
        glowFilter={glowFilter}
        expressionScale={expressionScale}
      />

      {/* Audio-driven mouth */}
      <ZevaMouth
        mouthShape={expression.spec.mouthShape}
        color={expression.eyePrimary}
        speechAmplitude={speechAmplitude}
        isSpeaking={isSpeaking}
        glowFilter={glowFilter}
      />

      {/* Subtle scanning line when SEARCHING */}
      {expression.state === 'SEARCHING' && (
        <rect
          x="50"
          y="98"
          width="100"
          height="2.5"
          rx="1.25"
          fill={expression.glowColor}
          opacity="0.45"
        />
      )}
    </g>
  );
}
