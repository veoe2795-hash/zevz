'use client';

import { ZEVA_SPEC, type ZevaRobotConfig, type ZevaState, type ZevaStateSpec } from '@/lib/zeva-spec';

export interface ResolvedZevaExpression {
  state: ZevaState;
  spec: ZevaStateSpec;
  eyePrimary: string;
  eyeSecondary: string;
  accentPrimary: string;
  accentSecondary: string;
  glowColor: string;
  glowStrength: number;
  headTiltDeg: number;
  bodyBobPx: number;
  blushOpacity: number;
}

export function resolveZevaExpression(
  state: ZevaState,
  config: ZevaRobotConfig
): ResolvedZevaExpression {
  const spec = ZEVA_SPEC.states[state] || ZEVA_SPEC.states.IDLE;
  const eyePreset = ZEVA_SPEC.eyeColorPresets[config.eyeColor] || ZEVA_SPEC.eyeColorPresets.cyan;
  const accentPreset = ZEVA_SPEC.accentColorPresets[config.accentColor] || ZEVA_SPEC.accentColorPresets.cyan_purple;

  // Use semantic state colors for Error/Success/Caring/Sleep; user eye preset for neutral/active states
  const overrideEye =
    state === 'ERROR'
      ? '#FB7185'
      : state === 'CARING' || state === 'LAUGHING'
        ? '#F472B6'
        : state === 'SUCCESS' || state === 'HAPPY'
          ? '#34D399'
          : state === 'SLEEPING'
            ? '#64748B'
            : eyePreset.primary;

  const glowColor =
    state === 'IDLE' || state === 'LISTENING' || state === 'SPEAKING'
      ? state === 'SPEAKING'
        ? accentPreset.glow
        : accentPreset.primary
      : spec.glowColor;

  const intensityScale = Math.max(0.3, Math.min(1.25, config.expressionIntensity));
  const rawGlow = spec.glowIntensity * config.glowIntensity;
  const glowStrength = config.disableFlashing ? Math.min(0.45, rawGlow) : rawGlow;

  return {
    state,
    spec,
    eyePrimary: overrideEye,
    eyeSecondary: eyePreset.secondary,
    accentPrimary: accentPreset.primary,
    accentSecondary: accentPreset.secondary,
    glowColor,
    glowStrength,
    headTiltDeg: config.reducedMotion ? 0 : spec.headTiltDeg * intensityScale,
    bodyBobPx: config.reducedMotion || !config.hoverEnabled ? 0 : spec.bodyBobPx * intensityScale,
    blushOpacity: Math.min(0.85, spec.blush * intensityScale),
  };
}
