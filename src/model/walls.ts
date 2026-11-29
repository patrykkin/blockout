import type { Contour, EnvObject, Id, Ladder, LevelEdge, Note, Opening, Ramp, Scene, Stairs, Vec2, Wall } from './types';

const DEFAULT_WIDTH = { door: 0.9, window: 1.2, gate: 2.5 } as const;

const same = (a: Vec2, b: Vec2) => a.x === b.x && a.y === b.y;

/** A closed outline repeats its first point at the end. */
export function isClosed(points: Vec2[]): boolean {
  return points.length > 3 && same(points[0]!, points[points.length - 1]!);
}

function mapEnv(scene: Scene, id: Id, fn: (e: EnvObject) => EnvObject): Scene {
  const i = scene.environment.findIndex((e) => e.id === id);
  if (i < 0) return scene;
  const environment = scene.environment.slice();
  environment[i] = fn(environment[i]!);
  return { ...scene, environment };
}

export function addWall(scene: Scene, id: Id, levelId: Id, points: Vec2[]): Scene {
  const wall: Wall = { kind: 'wall', id, levelId, points, thickness: 0.15, height: 2.7, type: 'full' };
  return { ...scene, environment: [...scene.environment, wall] };
}

/** Walls, contours and level edges: lines of points, drawn and edited the same way. */
export const isLine = (e: EnvObject | undefined): e is Wall | Contour | LevelEdge => e?.kind === 'wall' || e?.kind === 'contour' || e?.kind === 'levelEdge';

export function addLevelEdge(scene: Scene, id: Id, levelId: Id, points: Vec2[]): Scene {
  const edge: LevelEdge = { kind: 'levelEdge', id, levelId, points };
  return { ...scene, environment: [...scene.environment, edge] };
}

/**
 * Short ticks along a level edge, `spacing` apart and `len` long, on the lower side (right of the drawing direction
 * with y down; left when flipped). Every segment gets at least one, centred.
 */
export function edgeTicks(points: Vec2[], flip: boolean, spacing: number, len: number): Array<{ a: Vec2; b: Vec2 }> {
  const out: Array<{ a: Vec2; b: Vec2 }> = [];
  const side = flip ? -1 : 1;
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i]!;
    const q = points[i + 1]!;
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L === 0) continue;
    const ux = (q.x - p.x) / L;
    const uy = (q.y - p.y) / L;
    const n = Math.max(1, Math.floor(L / spacing));
    const gap = L / n;
    for (let k = 0; k < n; k++) {
      const a = { x: p.x + ux * gap * (k + 0.5), y: p.y + uy * gap * (k + 0.5) };
      out.push({ a, b: { x: a.x - uy * len * side, y: a.y + ux * len * side } });
    }
  }
  return out;
}

export function addContour(scene: Scene, id: Id, levelId: Id, points: Vec2[], elevation = 0): Scene {
  const contour: Contour = { kind: 'contour', id, levelId, points, elevation };
  return { ...scene, environment: [...scene.environment, contour] };
}

/** The open wall, contour or level edge on this level with an end point within `r` of p (atStart: its first point). */
export function openEndNear(scene: Scene, levelId: Id, p: Vec2, r: number): { id: Id; atStart: boolean; end: Vec2 } | null {
  for (const e of scene.environment) {
    if (!isLine(e) || e.levelId !== levelId || e.locked || isClosed(e.points)) continue;
    const first = e.points[0]!;
    const last = e.points.at(-1)!;
    if (Math.hypot(last.x - p.x, last.y - p.y) < r) return { id: e.id, atStart: false, end: last };
    if (Math.hypot(first.x - p.x, first.y - p.y) < r) return { id: e.id, atStart: true, end: first };
  }
  return null;
}

/**
 * Continue an open wall or contour with new points drawn from one of its ends (`points` start after that end).
 * Drawn from the first point they go in front (reversed), so its openings shift to keep their segments.
 */
export function extendShape(scene: Scene, id: Id, atStart: boolean, points: Vec2[]): Scene {
  const e = scene.environment.find((x) => x.id === id);
  if (!isLine(e) || points.length === 0) return scene;
  const next = atStart ? [...[...points].reverse(), ...e.points] : [...e.points, ...points];
  const s = mapEnv(scene, id, (x) => ({ ...x, points: next }) as EnvObject);
  return atStart ? remapOpenings(s, id, (o) => ({ segment: o.segment + points.length, offset: o.offset })) : s;
}

const RISER = 0.18; // m, a comfortable step
const TREAD = 0.28;

/**
 * S tool: stairs, ramp or ladder at pos, rot 0 (climbing toward +x), leading to the next level up (or its own if none).
 * Stairs get steps and length from the rise; a ramp gets a 1:12 slope.
 */
export function addFlight(scene: Scene, id: Id, kind: 'stairs' | 'ramp' | 'ladder', pos: Vec2, levelId: Id): Scene {
  const from = scene.levels.find((l) => l.id === levelId)?.elevation ?? 0;
  const up = scene.levels.filter((l) => l.elevation > from).sort((a, b) => a.elevation - b.elevation)[0];
  const rise = up ? up.elevation - from : 2.7;
  const base = { id, levelId, transform: { pos, rot: 0, levelId }, toLevelId: up?.id ?? levelId };
  const steps = Math.max(Math.round(rise / RISER), 2);
  const e: Stairs | Ramp | Ladder =
    kind === 'stairs'
      ? { ...base, kind, width: 1, steps, length: Math.round((steps - 1) * TREAD * 100) / 100 }
      : kind === 'ramp'
        ? { ...base, kind, width: 1.2, length: Math.round(rise * 12 * 10) / 10 }
        : { ...base, kind };
  return { ...scene, environment: [...scene.environment, e] };
}

/** N tool: a text note on the plan at pos (edit the text in the inspector). */
export function addNote(scene: Scene, id: Id, pos: Vec2, levelId: Id, text = 'Note'): Scene {
  const note: Note = { kind: 'note', id, levelId, transform: { pos, rot: 0, levelId }, text };
  return { ...scene, environment: [...scene.environment, note] };
}

/** Edit plain fields of any environment object (thickness, type, width, hinge, elevation…). */
export function updateEnv(scene: Scene, id: Id, patch: Record<string, unknown>): Scene {
  return mapEnv(scene, id, (e) => ({ ...e, ...patch }) as EnvObject);
}

/** Crowd areas (extras) share the outline edits of zones: `fn` gives the new polygon, null refuses. Null when `id` is no crowd. */
function mapCrowd(scene: Scene, id: Id, fn: (area: Vec2[]) => Vec2[] | null): Scene | null {
  const x = scene.extras.find((e) => e.id === id && e.kind === 'area' && e.area);
  if (!x) return null;
  const area = fn(x.area!);
  return area ? { ...scene, extras: scene.extras.map((e) => (e.id === id ? { ...e, area } : e)) } : scene;
}

/** Shift a wall, contour, zone or crowd area as a whole. Its openings ride along (they are stored relative to the wall). */
export function translateShape(scene: Scene, id: Id, d: Vec2): Scene {
  const move = (pts: Vec2[]) => pts.map((p) => ({ x: p.x + d.x, y: p.y + d.y }));
  const crowd = mapCrowd(scene, id, move);
  if (crowd) return crowd;
  return mapEnv(scene, id, (e) => {
    if (isLine(e)) return { ...e, points: move(e.points) };
    if (e.kind === 'zone') return { ...e, polygon: move(e.polygon) };
    return e;
  });
}

/** Move one vertex (wall, contour or zone). On a closed outline the first and last point move together. */
export function setShapePoint(scene: Scene, id: Id, index: number, pos: Vec2): Scene {
  const crowd = mapCrowd(scene, id, (a) => a.map((p, i) => (i === index ? pos : p)));
  if (crowd) return crowd;
  return mapEnv(scene, id, (e) => {
    if (e.kind === 'zone') return { ...e, polygon: e.polygon.map((p, i) => (i === index ? pos : p)) };
    if (!isLine(e)) return e;
    const last = e.points.length - 1;
    const closed = isClosed(e.points);
    const points = e.points.map((p, i) => (i === index || (closed && (i === 0 || i === last) && (index === 0 || index === last)) ? pos : p));
    return { ...e, points };
  });
}

const dist = (a: Vec2, b: Vec2) => Math.hypot(b.x - a.x, b.y - a.y);

/** Re-home a wall's openings after its points change: `fn` gives the new segment/offset, or null to drop it. */
function remapOpenings(scene: Scene, wallId: Id, fn: (o: Opening) => { segment: number; offset: number } | null): Scene {
  const environment: EnvObject[] = [];
  for (const e of scene.environment) {
    if (e.kind !== 'door' && e.kind !== 'window' && e.kind !== 'gate') environment.push(e);
    else if (e.wallId !== wallId) environment.push(e);
    else {
      const at = fn(e);
      if (at) environment.push(at.segment === e.segment && at.offset === e.offset ? e : { ...e, ...at });
    }
  }
  return { ...scene, environment };
}

/**
 * Insert a point into segment `segment` (wall, contour or zone; for a zone the last segment closes the polygon).
 * The new point gets index segment + 1. Openings past it move to the second half.
 */
export function insertShapePoint(scene: Scene, id: Id, segment: number, pos: Vec2): Scene {
  const insert = (pts: Vec2[]) => [...pts.slice(0, segment + 1), pos, ...pts.slice(segment + 1)];
  const crowd = mapCrowd(scene, id, insert);
  if (crowd) return crowd;
  const e = scene.environment.find((x) => x.id === id);
  if (!e) return scene;
  if (e.kind === 'zone') return mapEnv(scene, id, () => ({ ...e, polygon: insert(e.polygon) }));
  if (!isLine(e)) return scene;
  const a = e.points[segment];
  if (!a || !e.points[segment + 1]) return scene;
  const s = mapEnv(scene, id, () => ({ ...e, points: insert(e.points) }));
  const first = dist(a, pos);
  return remapOpenings(s, id, (o) =>
    o.segment > segment ? { segment: o.segment + 1, offset: o.offset } : o.segment === segment && o.offset >= first ? { segment: segment + 1, offset: o.offset - first } : o,
  );
}

/**
 * Remove a point. Its two segments merge (openings keep their place along the wall); at the end of an open wall
 * the end segment goes with its openings. Refused when the shape would get too small
 * (open line: 2 points, closed outline / zone: 3 corners).
 */
export function removeShapePoint(scene: Scene, id: Id, index: number): Scene {
  const crowd = mapCrowd(scene, id, (a) => (a.length > 3 ? a.filter((_, i) => i !== index) : null));
  if (crowd) return crowd;
  const e = scene.environment.find((x) => x.id === id);
  if (!e) return scene;
  if (e.kind === 'zone') return e.polygon.length > 3 ? mapEnv(scene, id, () => ({ ...e, polygon: e.polygon.filter((_, i) => i !== index) })) : scene;
  if (!isLine(e)) return scene;
  const pts = e.points;
  const last = pts.length - 1;
  const closed = isClosed(pts);
  if (index < 0 || index > last || pts.length <= (closed ? 4 : 2)) return scene;
  const segLen = (j: number) => dist(pts[j]!, pts[j + 1]!);
  if (closed && (index === 0 || index === last)) {
    // The closing corner: the outline restarts at the next point; the last and first segments merge.
    const points = [...pts.slice(1, last), pts[1]!];
    const s = mapEnv(scene, id, () => ({ ...e, points }));
    return remapOpenings(s, id, (o) => (o.segment === 0 ? { segment: last - 2, offset: o.offset + segLen(last - 1) } : { segment: o.segment - 1, offset: o.offset }));
  }
  const s = mapEnv(scene, id, () => ({ ...e, points: pts.filter((_, i) => i !== index) }));
  if (index === 0) return remapOpenings(s, id, (o) => (o.segment === 0 ? null : { segment: o.segment - 1, offset: o.offset }));
  if (index === last) return remapOpenings(s, id, (o) => (o.segment === last - 1 ? null : o));
  return remapOpenings(s, id, (o) =>
    o.segment === index ? { segment: index - 1, offset: o.offset + segLen(index - 1) } : o.segment > index ? { segment: o.segment - 1, offset: o.offset } : o,
  );
}

function segments(wall: { points: Vec2[] }) {
  return wall.points.slice(0, -1).map((a, i) => {
    const b = wall.points[i + 1]!;
    return { i, a, b, len: Math.hypot(b.x - a.x, b.y - a.y) };
  });
}

/** The point on the polyline nearest to `p`: its segment, distance `t` along that segment, and the point `q`. */
function nearestOn(shape: { points: Vec2[] }, p: Vec2): { segment: number; t: number; len: number; q: Vec2 } | null {
  let best: { segment: number; t: number; d: number; len: number; q: Vec2 } | null = null;
  for (const { i, a, b, len } of segments(shape)) {
    if (len === 0) continue;
    const t = Math.min(Math.max(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len, 0), len);
    const q = { x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (!best || d < best.d) best = { segment: i, t, d, len, q };
  }
  return best;
}

/** A new corner closer than this to an existing one is refused, metres. */
const MIN_SEGMENT = 0.1;

/** New corner on a wall or contour at the point nearest to `p` (right-click "Add corner here"). */
export function insertPointAt(scene: Scene, id: Id, p: Vec2): Scene {
  const e = scene.environment.find((x) => x.id === id);
  if (!isLine(e)) return scene;
  const at = nearestOn(e, p);
  if (!at || at.t < MIN_SEGMENT || at.len - at.t < MIN_SEGMENT) return scene; // on an existing corner
  return insertShapePoint(scene, id, at.segment, at.q);
}

/** New door/window/gate centred in the widest free gap of the wall, so repeated adds never stack on each other. */
export function addOpening(scene: Scene, id: Id, wallId: Id, kind: Opening['kind']): Scene {
  const wall = scene.environment.find((e): e is Wall => e.kind === 'wall' && e.id === wallId);
  if (!wall) return scene;
  const taken = scene.environment.filter((e): e is Opening => (e.kind === 'door' || e.kind === 'window' || e.kind === 'gate') && e.wallId === wallId);
  let best: { segment: number; start: number; gap: number } | null = null;
  for (const { i, len } of segments(wall)) {
    const used = taken.filter((o) => o.segment === i).sort((a, b) => a.offset - b.offset);
    let from = 0;
    for (const o of [...used, { offset: len, width: 0 }]) {
      const gap = o.offset - from;
      if (!best || gap > best.gap) best = { segment: i, start: from, gap };
      from = Math.max(from, o.offset + o.width);
    }
  }
  if (!best || best.gap <= 0) return scene;
  const width = Math.min(DEFAULT_WIDTH[kind], best.gap);
  const opening: Opening = {
    kind,
    id,
    levelId: wall.levelId,
    wallId,
    segment: best.segment,
    offset: best.start + (best.gap - width) / 2,
    width,
    ...(kind === 'door' ? { hinge: 'left' as const, swing: 'in' as const, state: 'closed' as const } : {}),
    ...(kind === 'window' ? { sillHeight: 0.9 } : {}),
  };
  return { ...scene, environment: [...scene.environment, opening] };
}

/** Slide an opening so its centre sits at the point on its wall nearest to `p` (may jump to another segment). */
export function slideOpening(scene: Scene, id: Id, p: Vec2): Scene {
  const o = scene.environment.find((e): e is Opening => e.id === id && (e.kind === 'door' || e.kind === 'window' || e.kind === 'gate'));
  const wall = o && scene.environment.find((e): e is Wall => e.kind === 'wall' && e.id === o.wallId);
  if (!o || !wall) return scene;
  const best = nearestOn(wall, p);
  if (!best) return scene;
  const offset = Math.min(Math.max(best.t - o.width / 2, 0), Math.max(best.len - o.width, 0));
  return mapEnv(scene, id, (e) => ({ ...e, segment: best.segment, offset }) as EnvObject);
}

/** Narrowest door / window / gate the end handles allow, metres. */
const MIN_OPENING = 0.3;

/**
 * Drag one end of an opening along its wall segment (end 0 = start, 1 = far end): the other end stays put.
 * The opening stays on its segment and at least MIN_OPENING wide.
 */
export function resizeOpening(scene: Scene, id: Id, end: 0 | 1, p: Vec2): Scene {
  const o = scene.environment.find((e): e is Opening => e.id === id && (e.kind === 'door' || e.kind === 'window' || e.kind === 'gate'));
  const wall = o && scene.environment.find((e): e is Wall => e.kind === 'wall' && e.id === o.wallId);
  const seg = wall && segments(wall)[o.segment];
  if (!o || !seg || seg.len === 0) return scene;
  const { a, b, len } = seg;
  const t = Math.min(Math.max(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len, 0), len);
  const far = o.offset + o.width;
  const next = end === 0 ? { offset: Math.min(t, far - MIN_OPENING), width: far - Math.min(t, far - MIN_OPENING) } : { offset: o.offset, width: Math.max(t - o.offset, MIN_OPENING) };
  return mapEnv(scene, id, (e) => ({ ...e, ...next }) as EnvObject);
}

/** Round to the snap grid (metres). Divides by 1/step so 0.1 steps give 0.3, not 0.30000000000000004. */
export function snapPoint(p: Vec2, step: number): Vec2 {
  const k = 1 / step;
  return { x: Math.round(p.x * k) / k, y: Math.round(p.y * k) / k };
}

/** Constrain `p` so the segment from `from` runs at a multiple of `stepRad` (Shift while drawing). */
export function constrainAngle(from: Vec2, p: Vec2, stepRad: number): Vec2 {
  const len = Math.hypot(p.x - from.x, p.y - from.y);
  const a = Math.round(Math.atan2(p.y - from.y, p.x - from.x) / stepRad) * stepRad;
  return { x: from.x + Math.cos(a) * len, y: from.y + Math.sin(a) * len };
}
