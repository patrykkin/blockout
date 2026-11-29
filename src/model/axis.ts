/**
 * Line of action (180° rule). Works per coverage group: each pair has its own axis.
 */
import type { Vec2 } from './types';

/** +1 or -1: which side of the line a→b the point p lies on. Points on the line count as +1. */
export function sideOfAxis(a: Vec2, b: Vec2, p: Vec2): 1 | -1 {
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  return cross >= 0 ? 1 : -1;
}

/**
 * The "good" side is where most cameras already stand; on a tie, the first camera decides.
 * Returns 0 when there are no cameras.
 */
export function goodSide(a: Vec2, b: Vec2, cameras: Vec2[]): 1 | -1 | 0 {
  if (cameras.length === 0) return 0;
  const sum = cameras.reduce((acc, c) => acc + sideOfAxis(a, b, c), 0);
  if (sum === 0) return sideOfAxis(a, b, cameras[0]!);
  return sum > 0 ? 1 : -1;
}

/** Indices of cameras standing on the wrong side of the axis. */
export function crossingCameras(a: Vec2, b: Vec2, cameras: Vec2[]): number[] {
  const g = goodSide(a, b, cameras);
  if (g === 0) return [];
  return cameras.flatMap((c, i) => (sideOfAxis(a, b, c) !== g ? [i] : []));
}
