import type { DrawingStroke } from './agent-types';

/**
 * Validates custom AI-generated or user-previewed drawing plans before sending
 * to Microsoft Paint so the desktop companion reproduces the EXACT approved strokes.
 */
export interface CustomDrawingPlan {
  title: string;
  strokes: DrawingStroke[];
}

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function validateDrawingPlan(raw: unknown): {
  ok: true;
  plan: CustomDrawingPlan;
} | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Drawing plan must be an object.' };
  }
  const obj = raw as { title?: unknown; strokes?: unknown };
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : 'Custom Drawing';
  if (!Array.isArray(obj.strokes) || obj.strokes.length === 0) {
    return { ok: false, error: 'Drawing plan must contain at least 1 stroke.' };
  }
  if (obj.strokes.length > 40) {
    return { ok: false, error: 'Drawing plan cannot exceed 40 strokes for safety.' };
  }

  const strokes: DrawingStroke[] = [];
  for (const s of obj.strokes) {
    if (!s || typeof s !== 'object') continue;
    const item = s as { label?: unknown; color?: unknown; points?: unknown };
    if (!Array.isArray(item.points) || item.points.length < 2) continue;
    if (item.points.length > 80) {
      return { ok: false, error: 'A single stroke cannot exceed 80 points.' };
    }
    const pts: Array<[number, number]> = [];
    for (const pt of item.points) {
      if (!Array.isArray(pt) || pt.length !== 2) continue;
      const x = Number(pt[0]);
      const y = Number(pt[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      pts.push([
        Math.round(Math.max(0, Math.min(1000, x)) * 10) / 10,
        Math.round(Math.max(0, Math.min(600, y)) * 10) / 10,
      ]);
    }
    if (pts.length < 2) continue;
    const color =
      typeof item.color === 'string' && HEX_COLOR_RE.test(item.color) ? item.color : '#2563EB';
    const label =
      typeof item.label === 'string' && item.label.trim() ? item.label.trim().slice(0, 40) : 'Stroke';
    strokes.push({ label, color, points: pts });
  }

  if (strokes.length === 0) {
    return { ok: false, error: 'No valid strokes remained after validation.' };
  }
  return { ok: true, plan: { title, strokes } };
}
