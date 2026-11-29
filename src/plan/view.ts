import type { Vec2 } from '../model/types';
import type { Bounds } from '../model/scene';

/** Visible plan area in metres; becomes the SVG viewBox. */
export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MIN_W = 1;
const MAX_W = 1000;

/** Zoom by `factor` (>1 = out) keeping world point `p` under the cursor. */
export function zoomAt(vb: ViewBox, p: Vec2, factor: number): ViewBox {
  const f = Math.min(Math.max(factor, MIN_W / vb.w), MAX_W / vb.w);
  return { x: p.x - (p.x - vb.x) * f, y: p.y - (p.y - vb.y) * f, w: vb.w * f, h: vb.h * f };
}

/**
 * Two-finger pinch: the view at the start (`v0`, drawn by the screen matrix `m`) zoomed by the finger spread
 * (`dist0` → `dist`, client px), keeping world point `world` (first under the fingers' midpoint) under `mid` now.
 * The SVG fits the viewBox with "meet", so the screen offset of the viewBox origin stays fixed.
 */
export function pinchView(v0: ViewBox, m: { a: number; d: number; e: number; f: number }, world: Vec2, dist0: number, dist: number, mid: Vec2): ViewBox {
  const k = Math.min(Math.max(dist0 / (dist || 1), MIN_W / v0.w), MAX_W / v0.w);
  const ox = m.e + v0.x * m.a;
  const oy = m.f + v0.y * m.d;
  return { x: world.x - ((mid.x - ox) * k) / m.a, y: world.y - ((mid.y - oy) * k) / m.d, w: v0.w * k, h: v0.h * k };
}

/** `bottom` = share of the view kept free at the bottom (the beat bar and timeline sit over it). */
export function fitBounds(b: Bounds | null, margin = 1, bottom = 0): ViewBox {
  if (!b) return { x: -1, y: -1, w: 12, h: 8 };
  return { x: b.minX - margin, y: b.minY - margin, w: b.maxX - b.minX + 2 * margin, h: (b.maxY - b.minY + 2 * margin) / (1 - bottom) };
}
