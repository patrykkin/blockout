import { arcLength } from './arc';
import type { Id, PathKey, Scene, Transform, Vec2 } from './types';

/** A length for the plan: metres with centimetres. */
export const formatMetres = (m: number): string => `${m.toFixed(2)} m`;

/** A typed length in metres ("4.2", "4,25"); null when it is not a length above zero. */
export function parseLength(text: string): number | null {
  if (!/^\d*[.,]?\d*$/.test(text)) return null;
  const n = Number(text.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Length of each segment of an outline (wall, contour), in order. */
export function segmentLengths(points: Vec2[]): number[] {
  return points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y));
}

/** The point `length` metres from `from` in the direction of `toward` (along +x when they coincide). */
export function pointAtDistance(from: Vec2, toward: Vec2, length: number): Vec2 {
  const d = Math.hypot(toward.x - from.x, toward.y - from.y);
  if (d < 1e-9) return { x: from.x + length, y: from.y };
  return { x: from.x + ((toward.x - from.x) / d) * length, y: from.y + ((toward.y - from.y) / d) * length };
}

type Mover = { transform: Transform; path?: PathKey[] };

/** Length of the walk into each beat (beat order), along the same arcs playback uses. The first beat has none. */
function legs(scene: Scene, mover: Mover): Array<{ beatId: Id; length: number }> {
  const order = [...scene.beats].sort((a, b) => a.index - b.index).map((b) => b.id);
  const keyAt = (id: Id) => mover.path?.find((k) => k.beatId === id);
  const first = order.find((id) => keyAt(id)); // the path's first key has no segment, so no bend
  let pos = keyAt(order[0] ?? '')?.pos ?? mover.transform.pos;
  return order.map((beatId, i) => {
    const key = keyAt(beatId);
    if (i === 0 || !key) return { beatId, length: 0 };
    const length = arcLength(pos, key.pos, beatId === first ? 0 : (key.bend ?? 0));
    pos = key.pos;
    return { beatId, length };
  });
}

/** How far the actor (or camera) walks into `beatId` from where it stood in the beat before. */
export const legLength = (scene: Scene, mover: Mover, beatId: Id): number => legs(scene, mover).find((l) => l.beatId === beatId)?.length ?? 0;

/** The whole walk through the scene. */
export const pathLength = (scene: Scene, mover: Mover): number => legs(scene, mover).reduce((sum, l) => sum + l.length, 0);
