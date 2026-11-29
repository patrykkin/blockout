import type { Camera, Id, Opening, Scene, Transform, Vec2, Wall } from './types';
import { edgeKey, edgeTransform, forgetInGame, updateEdge } from './game';
import { isLine, translateShape } from './walls';
import { cameraRot } from './camera';

export type TransformPatch = Partial<Pick<Transform, 'pos' | 'rot'>>;

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Scene lists whose items may carry a `transform` (placed on the plan, movable). */
const PLACED = ['environment', 'actors', 'extras', 'props', 'cameras', 'lights'] as const;

function hasTransform(o: object): o is { transform: Transform } {
  return 'transform' in o && o.transform !== undefined;
}

export function findTransform(scene: Scene, id: Id): Transform | undefined {
  const edge = edgeTransform(scene, id);
  if (edge) return edge;
  for (const key of PLACED) {
    const o = (scene[key] as Array<{ id: Id }>).find((x) => x.id === id);
    if (o && hasTransform(o)) return o.transform;
  }
  return undefined;
}

function patchList<T extends { id: Id }>(list: T[], id: Id, patch: TransformPatch): T[] {
  const i = list.findIndex((o) => o.id === id && hasTransform(o));
  if (i < 0) return list;
  const o = list[i] as T & { transform: Transform };
  const next = list.slice();
  next[i] = { ...o, transform: { ...o.transform, ...patch } };
  return next;
}

/** Move/rotate one object. Returns the same scene if `id` has no transform (walls, openings, unknown ids). */
export function setTransform(scene: Scene, id: Id, patch: TransformPatch): Scene {
  const edge = edgeKey(id);
  if (edge) return updateEdge(scene, edge, patch);
  for (const key of PLACED) {
    const list = scene[key] as Array<{ id: Id }>;
    const next = patchList(list, id, patch);
    if (next !== list) return { ...scene, [key]: next };
  }
  return scene;
}

/**
 * Move several objects by the same offset (dragging a multi-selection). Placed objects shift their position,
 * walls / contours / zones their points, point-aimed cameras their aim point. Locked ones, openings (they ride on their wall) and ids without a place stay.
 */
export function moveMany(scene: Scene, ids: Id[], d: Vec2): Scene {
  let s = scene;
  for (const id of ids) {
    if (scene.environment.some((e) => e.id === id && e.locked) || scene.props.some((p) => p.id === id && p.locked)) continue;
    const t = findTransform(s, id);
    s = t ? setTransform(s, id, { pos: { x: t.pos.x + d.x, y: t.pos.y + d.y } }) : translateShape(s, id, d);
  }
  // A camera aimed at a point carries its point along, so the moved setup keeps looking the same way.
  const shift = (p: Vec2) => ({ x: p.x + d.x, y: p.y + d.y });
  return {
    ...s,
    cameras: s.cameras.map((c) => (ids.includes(c.id) && c.target.kind === 'point' ? { ...c, target: { kind: 'point', p: shift(c.target.p) } } : c)),
  };
}

/** Movable objects on one level whose position lies inside the rectangle a–b (marquee selection). Locked ones are skipped. */
export function idsInRect(scene: Scene, levelId: Id, a: Vec2, b: Vec2): Id[] {
  const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  const ids: Id[] = [];
  for (const key of PLACED) {
    for (const o of scene[key] as Array<{ id: Id; locked?: boolean }>) {
      if (!hasTransform(o) || o.locked || o.transform.levelId !== levelId) continue;
      const { x, y } = o.transform.pos;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) ids.push(o.id);
    }
  }
  return ids;
}

/** Extent of everything drawn on one level, or null if the level is empty. */
export function sceneBounds(scene: Scene, levelId: Id): Bounds | null {
  const pts: Vec2[] = [];
  for (const e of scene.environment) {
    if (e.levelId !== levelId) continue;
    if (isLine(e)) pts.push(...e.points);
    else if (e.kind === 'zone') pts.push(...e.polygon);
    else if (hasTransform(e)) pts.push(e.transform.pos);
  }
  for (const key of ['actors', 'extras', 'props', 'cameras', 'lights'] as const) {
    for (const o of scene[key] as Array<{ transform?: Transform }>) {
      if (o.transform?.levelId === levelId) pts.push(o.transform.pos);
    }
  }
  if (pts.length === 0) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/**
 * Where an opening sits on its wall. `inward` points to the right of the segment direction,
 * which is the room interior for walls drawn clockwise on screen (x right, y down).
 */
export function openingSpan(wall: Wall, opening: Opening): { start: Vec2; end: Vec2; dir: Vec2; inward: Vec2 } | null {
  const a = wall.points[opening.segment];
  const b = wall.points[opening.segment + 1];
  if (!a || !b) return null;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0) return null;
  const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const start = { x: a.x + dir.x * opening.offset, y: a.y + dir.y * opening.offset };
  const end = { x: start.x + dir.x * opening.width, y: start.y + dir.y * opening.width };
  return { start, end, dir, inward: { x: -dir.y, y: dir.x } };
}

/** Shortest unused id with this prefix: "a1", "a2"… Short ids keep .blk diffs readable. */
export function newId(scene: Scene, prefix: string): Id {
  const used = new Set<Id>([scene.levels, scene.beats, scene.groups, ...PLACED.map((k) => scene[k])].flat().map((o) => o.id));
  let i = 1;
  while (used.has(`${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

/** What `duplicateAt` can copy: actors, single extras, cameras, props, lights, plan notes. */
export function canDuplicate(scene: Scene, id: Id): boolean {
  return (
    [scene.actors, scene.cameras, scene.props, scene.lights].some((l) => l.some((o) => o.id === id)) ||
    scene.extras.some((x) => x.id === id && !!x.transform) ||
    scene.environment.some((e) => e.id === id && e.kind === 'note')
  );
}

/** Id prefix for a copy of `id` (same as the tool that places that kind). */
export function duplicatePrefix(scene: Scene, id: Id): string {
  if (scene.actors.some((a) => a.id === id)) return 'a';
  if (scene.cameras.some((c) => c.id === id)) return 'c';
  if (scene.props.some((p) => p.id === id)) return 'p';
  if (scene.lights.some((l) => l.id === id)) return 'lt';
  if (scene.environment.some((e) => e.id === id && e.kind === 'note')) return 'n';
  return 'x';
}

/**
 * Copy of an actor, single extra, camera, prop, light or plan note standing at `pos` on `levelId` (paste / duplicate).
 * What happens per beat — paths, focus marks, camera moves, hand-overs, game triggers — stays with the original.
 * Same scene for anything else (walls, groups, crowd areas, unknown ids).
 */
export function duplicateAt(scene: Scene, id: Id, copyId: Id, pos: Vec2, levelId: Id): Scene {
  const at = (t: Transform | undefined): Transform => ({ pos, rot: t?.rot ?? 0, levelId });
  const actor = scene.actors.find((a) => a.id === id);
  if (actor) {
    const { path: _, ...rest } = actor;
    return { ...scene, actors: [...scene.actors, { ...rest, id: copyId, name: `${actor.name} copy`, transform: at(actor.transform) }] };
  }
  const extra = scene.extras.find((x) => x.id === id && x.transform);
  if (extra) {
    const { path: _, ...rest } = extra;
    return { ...scene, extras: [...scene.extras, { ...rest, id: copyId, levelId, transform: at(extra.transform) }] };
  }
  const cam = scene.cameras.find((c) => c.id === id);
  if (cam) {
    const { focusMarks: _m, move: _v, attach: _a, ...rest } = cam; // the copy stands free where it is dropped
    const copy = { ...rest, id: copyId, transform: at(cam.transform) };
    copy.transform.rot = cameraRot(scene, copy); // aimed copies look at their target from the new spot
    return { ...scene, cameras: [...scene.cameras, copy] };
  }
  const prop = scene.props.find((x) => x.id === id);
  if (prop) {
    const { holders: _h, attachedTo: _a, game, ...rest } = prop;
    const { triggerId: _t, ...keep } = game ?? {};
    const copy = { ...rest, id: copyId, name: `${prop.name} copy`, transform: at(prop.transform), ...(game ? { game: keep } : {}) };
    return { ...scene, props: [...scene.props, copy] };
  }
  const light = scene.lights.find((l) => l.id === id);
  if (light) return { ...scene, lights: [...scene.lights, { ...light, id: copyId, transform: at(light.transform) }] };
  const note = scene.environment.find((e) => e.id === id && e.kind === 'note');
  if (note?.kind === 'note') return { ...scene, environment: [...scene.environment, { ...note, id: copyId, levelId, transform: at(note.transform) }] };
  return scene;
}

/** Drop a camera's target, freezing the facing it had (its stored `rot` may be stale while it was aimed). */
function stopAiming<C extends Camera>(scene: Scene, c: C): C {
  return { ...c, target: { kind: 'none' }, transform: { ...c.transform, rot: cameraRot(scene, c) } };
}

/**
 * Remove one object and every reference to it, so the file never points at a missing id:
 * an actor leaves its groups (and their axis), cameras aimed at it stop aiming,
 * props it held stay where the actor stood, its stand-in becomes a principal; a wall takes its doors and windows with it;
 * a coverage group releases its cameras; game steps, QTEs and the player that point at it are cleared.
 * The game entry and exit are not deleted (every game layer has both).
 */
export function deleteObject(scene: Scene, id: Id): Scene {
  return forgetInGame(removeObject(scene, id), id);
}

function removeObject(scene: Scene, id: Id): Scene {
  const actor = scene.actors.find((a) => a.id === id);
  if (actor) {
    return {
      ...scene,
      actors: scene.actors
        .filter((a) => a.id !== id)
        .map((a) => {
          if (a.standInFor !== id) return a;
          const { standInFor, ...rest } = a; // nobody left to stand in for
          return { ...rest, role: 'principal' as const };
        }),
      groups: scene.groups.map((g) => {
        if (!g.members.includes(id)) return g;
        const { axis, ...rest } = g;
        const members = g.members.filter((m) => m !== id);
        return axis && !axis.includes(id) ? { ...rest, axis, members } : { ...rest, members };
      }),
      cameras: scene.cameras.map((c) => {
        // Cameras attached to it stay where they stand, free.
        const { attach, ...free } = c;
        const d = attach?.actorId === id ? free : c;
        return d.target.kind === 'actor' && d.target.id === id ? stopAiming(scene, d) : d;
      }),
      props: scene.props.map((p) => {
        // Hand-overs to the deleted actor become "put down".
        const handed = p.holders && Object.values(p.holders).some((h) => h?.actorId === id);
        const q = handed ? { ...p, holders: Object.fromEntries(Object.entries(p.holders!).map(([b, h]) => [b, h?.actorId === id ? null : h])) } : p;
        if (q.attachedTo?.actorId !== id) return q;
        const { attachedTo, ...rest } = q;
        return { ...rest, transform: q.transform ?? actor.transform };
      }),
    };
  }
  if (scene.groups.some((g) => g.id === id)) {
    // A deleted group frees its cameras: they leave the group and stop aiming at it (keeping their facing).
    return {
      ...scene,
      groups: scene.groups.filter((g) => g.id !== id),
      cameras: scene.cameras.map((c) => {
        const aimed = c.target.kind === 'group' && c.target.id === id;
        if (c.groupId !== id && !aimed) return c;
        const { groupId, ...rest } = c;
        const freed = aimed ? stopAiming(scene, rest) : rest;
        return { ...freed, ...(groupId !== id ? { groupId } : {}) };
      }),
    };
  }
  for (const key of PLACED) {
    const list = scene[key] as Array<{ id: Id; wallId?: Id }>;
    if (!list.some((o) => o.id === id)) continue;
    return { ...scene, [key]: list.filter((o) => o.id !== id && o.wallId !== id) };
  }
  return scene;
}
