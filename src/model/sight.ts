/**
 * Line of sight on the plan: which wall pieces block a camera, and the frustum cut where they do.
 * Full walls block; glass and half-height walls don't. Openings are gaps, except a closed door.
 */
import type { Camera, Id, Opening, Scene, Vec2 } from './types';
import { cameraFov, cameraRot, frustum } from './camera';

type Segment = [Vec2, Vec2];

/** Opaque wall pieces on a level, with the gaps of open doors, windows and gates cut out. */
export function occluders(scene: Scene, levelId: Id): Segment[] {
  const out: Segment[] = [];
  for (const w of scene.environment) {
    if (w.kind !== 'wall' || w.levelId !== levelId || w.type !== 'full') continue;
    const gaps = scene.environment.filter(
      (o): o is Opening => (o.kind === 'door' || o.kind === 'window' || o.kind === 'gate') && o.wallId === w.id && !(o.kind === 'door' && o.state === 'closed'),
    );
    w.points.slice(0, -1).forEach((a, i) => {
      const b = w.points[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len === 0) return;
      const at = (t: number): Vec2 => ({ x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len });
      let from = 0;
      for (const o of gaps.filter((g) => g.segment === i).sort((p, q) => p.offset - q.offset)) {
        if (o.offset > from) out.push([at(from), at(o.offset)]);
        from = Math.max(from, o.offset + o.width);
      }
      if (from < len) out.push([at(from), at(len)]);
    });
  }
  return out;
}

/** Distance along the ray from c in direction (dx, dy) to segment s, or Infinity if it misses. */
function hit(c: Vec2, dx: number, dy: number, [a, b]: Segment): number {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-12) return Infinity;
  const t = ((a.x - c.x) * ey - (a.y - c.y) * ex) / den; // along the ray
  const u = ((a.x - c.x) * dy - (a.y - c.y) * dx) / den; // along the segment
  return t > 1e-6 && u >= 0 && u <= 1 ? t : Infinity;
}

const RAYS = 48;

/**
 * The frustum as seen on the plan: the triangle from `frustum`, cut short where a wall blocks it.
 * Rays fan across the field of view, plus two at every wall end inside it so corners stay crisp.
 */
export function visibleFrustum(scene: Scene, cam: Camera, walls: Segment[] = occluders(scene, cam.transform.levelId), length?: number): Vec2[] {
  const tri = frustum(scene, cam, length);
  // Only walls whose bounding box touches the triangle's can cut it (most of a big set is far away).
  const [minX, maxX] = [Math.min(...tri.map((q) => q.x)), Math.max(...tri.map((q) => q.x))];
  const [minY, maxY] = [Math.min(...tri.map((q) => q.y)), Math.max(...tri.map((q) => q.y))];
  walls = walls.filter(([a, b]) => Math.max(a.x, b.x) >= minX && Math.min(a.x, b.x) <= maxX && Math.max(a.y, b.y) >= minY && Math.min(a.y, b.y) <= maxY);
  if (walls.length === 0) return tri;
  const c = cam.transform.pos;
  const rot = cameraRot(scene, cam);
  const half = cameraFov(cam, scene).h / 2;
  const reach = Math.hypot(tri[1].x - c.x, tri[1].y - c.y) * Math.cos(half); // distance to the far edge, straight ahead
  const rel = (p: Vec2) => Math.atan2(Math.sin(Math.atan2(p.y - c.y, p.x - c.x) - rot), Math.cos(Math.atan2(p.y - c.y, p.x - c.x) - rot));
  const angles = Array.from({ length: RAYS + 1 }, (_, i) => -half + (2 * half * i) / RAYS);
  for (const [a, b] of walls)
    for (const p of [a, b]) {
      const r = rel(p);
      if (Math.abs(r) < half) angles.push(r - 1e-4, r + 1e-4);
    }
  angles.sort((p, q) => p - q);
  const points = angles.map((r) => {
    const dx = Math.cos(rot + r);
    const dy = Math.sin(rot + r);
    const d = Math.min(reach / Math.cos(r), ...walls.map((s) => hit(c, dx, dy, s)));
    return { x: c.x + dx * d, y: c.y + dy * d };
  });
  return [c, ...points];
}

const BEHIND_HALF = Math.PI / 3; // the crew-safe zone counts a 120° wedge behind each camera, not its sides

/** Wedge behind a camera (apex at the camera), `length` metres straight back: where crew can stand for it. */
export function behindWedge(scene: Scene, cam: Camera, length: number): [Vec2, Vec2, Vec2] {
  const back = cameraRot(scene, cam) + Math.PI;
  const c = cam.transform.pos;
  const d = length / Math.cos(BEHIND_HALF);
  const edge = (a: number): Vec2 => ({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d });
  return [c, edge(back - BEHIND_HALF), edge(back + BEHIND_HALF)];
}

const CLEAR = 0.3; // m kept from walls and furniture
const MIN_TO_SUBJECT = 0.6;

/**
 * Where a camera proposed at p can really stand when it looks at `subject`: pulled back toward the subject
 * so it stays on this side of every wall (any type) and off furniture. Used by the coverage presets.
 */
export function clearSpot(scene: Scene, levelId: Id, subject: Vec2, p: Vec2): Vec2 {
  const dist = Math.hypot(p.x - subject.x, p.y - subject.y);
  if (dist <= MIN_TO_SUBJECT) return p;
  const dx = (p.x - subject.x) / dist;
  const dy = (p.y - subject.y) / dist;
  let d = dist;
  for (const w of scene.environment)
    if (w.kind === 'wall' && w.levelId === levelId)
      w.points.slice(0, -1).forEach((a, i) => {
        const b = w.points[i + 1]!;
        // CLEAR from the wall itself: at a slant the ray needs CLEAR / sin(angle) to keep it.
        const sin = Math.abs(dx * (b.y - a.y) - dy * (b.x - a.x)) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
        d = Math.min(d, hit(subject, dx, dy, [a, b]) - CLEAR / Math.max(sin, 1e-6));
      });
  const objects = scene.environment.filter((e) => e.kind === 'object' && e.levelId === levelId);
  const blocked = (q: Vec2) =>
    objects.some((o) => {
      if (o.kind !== 'object') return false;
      const { pos, rot } = o.transform;
      const lx = (q.x - pos.x) * Math.cos(rot) + (q.y - pos.y) * Math.sin(rot);
      const ly = -(q.x - pos.x) * Math.sin(rot) + (q.y - pos.y) * Math.cos(rot);
      return Math.abs(lx) < o.size.w / 2 + CLEAR && Math.abs(ly) < o.size.d / 2 + CLEAR;
    });
  const at = (t: number): Vec2 => ({ x: subject.x + dx * t, y: subject.y + dy * t });
  d = Math.max(d, MIN_TO_SUBJECT);
  while (d > MIN_TO_SUBJECT && blocked(at(d))) d -= 0.1;
  return d >= dist ? p : at(d);
}

/** Convex hull of points (monotone chain). */
export function convexHull(ps: Vec2[]): Vec2[] {
  const pts = [...ps].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Vec2[]) => {
    const h: Vec2[] = [];
    for (const p of list) {
      while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/** What a moving camera sees between its sampled views: each view joined to the next by their hull (no gaps; covers a little more, never less). */
export function sweptViews(views: Vec2[][]): Vec2[][] {
  if (views.length < 2) return views;
  return views.slice(1).map((v, i) => convexHull([...views[i]!, ...v]));
}

/** Height counted for crew in the crew-safe zone (m). */
export const CREW_HEIGHT = 1.9;

/**
 * How far ahead a camera can see someone `tall` standing on its floor, from its height and tilt (roll ignored).
 * Looking down: nobody beyond where the top of frame meets the floor. Looking up: nobody beyond where the bottom
 * of frame passes over their heads. Infinity when the frame holds the horizon.
 */
export function standingReach(scene: Scene, cam: Camera, tall = CREW_HEIGHT): number {
  const half = cameraFov(cam, scene).v / 2;
  const top = cam.tilt + half;
  const bottom = cam.tilt - half;
  if (top < 0) return cam.height / Math.tan(-top);
  if (bottom > 0) return cam.height >= tall ? 0 : (tall - cam.height) / Math.tan(bottom);
  return Infinity;
}
