import { ZEVA_SPEC, type ZevaMotionMode } from '@/lib/zeva-spec';

export interface ZevaPoint {
  x: number;
  y: number;
}

export interface ZevaBounds {
  width: number;
  height: number;
}

/**
 * Pure screen-boundary clamping for the floating ZEVA visual overlay.
 * Note: This strictly moves the ZEVA widget UI and NEVER touches the OS mouse cursor.
 */
export function clampOverlayPosition(
  pos: ZevaPoint,
  widgetSize: ZevaBounds,
  viewport: ZevaBounds,
  margin = 12
): ZevaPoint {
  const maxX = Math.max(margin, viewport.width - widgetSize.width - margin);
  const maxY = Math.max(margin, viewport.height - widgetSize.height - margin);
  return {
    x: Math.round(Math.max(margin, Math.min(maxX, pos.x))),
    y: Math.round(Math.max(margin, Math.min(maxY, pos.y))),
  };
}

export function getHomeOverlayPosition(
  widgetSize: ZevaBounds,
  viewport: ZevaBounds,
  margin = 20
): ZevaPoint {
  return clampOverlayPosition(
    {
      x: viewport.width - widgetSize.width - margin,
      y: viewport.height - widgetSize.height - margin - 68,
    },
    widgetSize,
    viewport,
    margin
  );
}

/**
 * Computes a gentle safe waypoint around the home position for the active movement mode.
 */
export function computeRoamWaypoint(
  home: ZevaPoint,
  mode: ZevaMotionMode,
  stepIndex: number,
  widgetSize: ZevaBounds,
  viewport: ZevaBounds
): ZevaPoint {
  const spec = ZEVA_SPEC.movementModes[mode] || ZEVA_SPEC.movementModes.calm;
  if (spec.rangePx <= 0 || spec.speed <= 0) return home;

  const angle = stepIndex * 1.618 * Math.PI;
  const rx = spec.rangePx;
  const ry = Math.round(spec.rangePx * 0.55);
  const target = {
    x: home.x + Math.cos(angle) * rx,
    y: home.y + Math.sin(angle * 0.8) * ry,
  };
  return clampOverlayPosition(target, widgetSize, viewport, 16);
}

export function getMovementTransitionMs(mode: ZevaMotionMode, speedMultiplier = 1): number {
  const spec = ZEVA_SPEC.movementModes[mode] || ZEVA_SPEC.movementModes.normal;
  const effectiveSpeed = Math.max(0.25, spec.speed * speedMultiplier);
  return Math.round(Math.max(900, Math.min(5000, 2600 / effectiveSpeed)));
}
