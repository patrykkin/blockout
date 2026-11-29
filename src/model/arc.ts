/**
 * Bent path segments: a circle arc through two keys, set by its signed sagitta `bend` (metres from the chord's
 * midpoint to the apex; + = apex on the left of the travel direction in plan view, which is −y for travel +x).
 * A circle, so a camera bent around an actor keeps its distance (an orbit). Everything here is derived.
 */
import type { Vec2 } from './types';

/** A drag this close to the straight line (m) makes the segment straight again. */
export const BEND_SNAP = 0.05;

type Circle = { c: Vec2; r: number; from: number; sweep: number };

const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** The arc's circle, or null when the segment is straight (no bend or no length). */
function circleOf(a: Vec2, b: Vec2, bend: number): Circle | null {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const h = len / 2;
  if (Math.abs(bend) < 1e-9 || h < 1e-6) return null;
  bend = Math.sign(bend) * Math.min(Math.abs(bend), len); // a key dragged close to the one before must not leave a loop
  const n = { x: (b.y - a.y) / len, y: -(b.x - a.x) / len }; // left of travel
  const r = (h * h + bend * bend) / (2 * bend); // signed like bend
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const c = { x: m.x + n.x * (bend - r), y: m.y + n.y * (bend - r) };
  const from = Math.atan2(a.y - c.y, a.x - c.x);
  const apex = Math.atan2(m.y + n.y * bend - c.y, m.x + n.x * bend - c.x);
  // Turn the way that passes the apex halfway.
  const sweep = Math.sign(wrap(apex - from)) * 4 * Math.atan(Math.abs(bend) / h);
  return { c, r: Math.abs(r), from, sweep };
}

/** Point at fraction `u` (0–1) of the way along the arc. */
export function arcPoint(a: Vec2, b: Vec2, bend: number, u: number): Vec2 {
  const k = circleOf(a, b, bend);
  if (!k) return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
  const t = k.from + k.sweep * u;
  return { x: k.c.x + k.r * Math.cos(t), y: k.c.y + k.r * Math.sin(t) };
}

/** Travel direction (radians) at fraction `u` along the arc. */
export function arcTangent(a: Vec2, b: Vec2, bend: number, u: number): number {
  const k = circleOf(a, b, bend);
  if (!k) return Math.atan2(b.y - a.y, b.x - a.x);
  return wrap(k.from + k.sweep * u + (Math.sign(k.sweep) * Math.PI) / 2);
}

/** `n + 1` points from `a` to `b` along the arc; just the two ends when straight. */
export function arcPoints(a: Vec2, b: Vec2, bend: number, n = 16): Vec2[] {
  if (!circleOf(a, b, bend)) return [a, b];
  return Array.from({ length: n + 1 }, (_, i) => arcPoint(a, b, bend, i / n));
}

export function arcLength(a: Vec2, b: Vec2, bend: number): number {
  const k = circleOf(a, b, bend);
  return k ? k.r * Math.abs(k.sweep) : Math.hypot(b.x - a.x, b.y - a.y);
}

/** Bend that puts the arc's apex level with `p`: its signed distance from the line a→b, to the centimetre. */
export function bendFromPoint(a: Vec2, b: Vec2, p: Vec2): number {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1e-3) return 0;
  const d = ((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / len;
  return Math.abs(d) < BEND_SNAP ? 0 : Math.round(d * 100) / 100;
}
