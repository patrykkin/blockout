import type { Actor, ExtraGroup, Id, PathKey, Scene, Vec2 } from './types';

function mapActor(scene: Scene, id: Id, fn: (a: Actor) => Actor): Scene {
  const i = scene.actors.findIndex((a) => a.id === id);
  if (i < 0) return scene;
  const actors = scene.actors.slice();
  actors[i] = fn(actors[i]!);
  return { ...scene, actors };
}

export function addActor(scene: Scene, id: Id, pos: Vec2, levelId: Id): Scene {
  const actor: Actor = { id, name: `ACTOR ${scene.actors.length + 1}`, role: 'principal', transform: { pos, rot: 0, levelId } };
  return { ...scene, actors: [...scene.actors, actor] };
}

/** Background dummy: grey, no name on the plan, never an axis member or aim target. */
export function addExtra(scene: Scene, id: Id, pos: Vec2, levelId: Id): Scene {
  const extra: ExtraGroup = { id, label: 'Extra', kind: 'single', transform: { pos, rot: 0, levelId }, levelId, behavior: 'standing' };
  return { ...scene, extras: [...scene.extras, extra] };
}

/** Crowd area: a polygon of background extras (people per m² → head count), walking by default. */
export function addCrowd(scene: Scene, id: Id, levelId: Id, area: Vec2[]): Scene {
  const crowd: ExtraGroup = { id, label: 'Crowd', kind: 'area', area, levelId, density: 0.5, behavior: 'walking' };
  return { ...scene, extras: [...scene.extras, crowd] };
}

/** Area of a polygon, m² (shoelace). */
export function polygonArea(pts: Vec2[]): number {
  return Math.abs(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length]!.y - pts[(i + 1) % pts.length]!.x * p.y, 0)) / 2;
}

/** Head count of a crowd: area × density, rounded (derived, never stored). */
export function crowdCount(x: ExtraGroup): number {
  return x.area ? Math.round(polygonArea(x.area) * (x.density ?? 0)) : (x.count ?? 1);
}

export function updateExtra(scene: Scene, id: Id, patch: Partial<Pick<ExtraGroup, 'label' | 'behavior' | 'count' | 'game' | 'density' | 'flow' | 'startBeatId'>>): Scene {
  return { ...scene, extras: scene.extras.map((x) => (x.id === id ? { ...x, ...patch } : x)) };
}

export function updateActor(scene: Scene, id: Id, patch: Partial<Pick<Actor, 'name' | 'eyeHeight'>>): Scene {
  return mapActor(scene, id, (a) => ({ ...a, ...patch }));
}

/**
 * Make `id` a stand-in for principal `forId`, or a principal again (forId null).
 * Only principals can be stood in for; an actor that becomes a stand-in releases its own stand-ins.
 */
export function setStandIn(scene: Scene, id: Id, forId: Id | null): Scene {
  const target = forId ? scene.actors.find((a) => a.id === forId) : undefined;
  if (forId && (forId === id || target?.role !== 'principal')) return scene;
  return {
    ...scene,
    actors: scene.actors.map((a) => {
      if (a.id === id) {
        const { standInFor: _s, ...rest } = a;
        return forId ? { ...rest, role: 'standIn' as const, standInFor: forId } : { ...rest, role: 'principal' as const };
      }
      if (forId && a.standInFor === id) {
        const { standInFor: _s, ...rest } = a;
        return { ...rest, role: 'principal' as const };
      }
      return a;
    }),
  };
}

/** Actors and single extras both walk paths: apply `fn` to whichever has this id. */
function mapMover(scene: Scene, id: Id, fn: <T extends { path?: PathKey[] }>(m: T) => T): Scene {
  if (scene.actors.some((a) => a.id === id)) return mapActor(scene, id, fn);
  if (scene.cameras.some((c) => c.id === id)) {
    // A camera keeps its path in `move`; a static move without a path is not written at all.
    return {
      ...scene,
      cameras: scene.cameras.map((c) => {
        if (c.id !== id) return c;
        const { path } = fn({ path: c.move?.path });
        const { move: _m, ...rest } = c;
        const { path: _p, ...move } = { type: 'static', ...c.move };
        return path?.length ? { ...rest, move: { ...move, path } } : move.type !== 'static' ? { ...rest, move } : rest;
      }),
    };
  }
  if (scene.lights.some((l) => l.id === id)) return { ...scene, lights: scene.lights.map((l) => (l.id === id ? fn(l) : l)) };
  return { ...scene, extras: scene.extras.map((x) => (x.id === id && x.transform ? fn(x) : x)) };
}

/** Add or move the path key of an actor, single extra, camera or light for one beat. Keys stay sorted by beat order. */
export function setPathKey(scene: Scene, actorId: Id, beatId: Id, pos: Vec2, rot?: number): Scene {
  const order = new Map(scene.beats.map((b) => [b.id, b.index]));
  return mapMover(scene, actorId, (a) => {
    const old = a.path?.find((k) => k.beatId === beatId);
    const path = [...(a.path ?? []).filter((k) => k.beatId !== beatId), { ...old, beatId, pos, ...(rot !== undefined && { rot }) }];
    path.sort((x, y) => (order.get(x.beatId) ?? 0) - (order.get(y.beatId) ?? 0));
    return { ...a, path };
  });
}

/** Bend the segment that arrives at this key into an arc (`model/arc.ts`); 0 makes it straight again. */
export function setPathBend(scene: Scene, id: Id, beatId: Id, bend: number): Scene {
  const path =
    scene.actors.find((a) => a.id === id)?.path ??
    scene.extras.find((x) => x.id === id)?.path ??
    scene.cameras.find((c) => c.id === id)?.move?.path ??
    scene.lights.find((l) => l.id === id)?.path;
  if (!path?.some((k) => k.beatId === beatId)) return scene;
  return mapMover(scene, id, (a) => ({
    ...a,
    path: a.path?.map((k) => {
      if (k.beatId !== beatId) return k;
      const { bend: _b, ...rest } = k;
      return bend ? { ...rest, bend } : rest;
    }),
  }));
}

/**
 * `after` with the bend dropped wherever a key now arrives from a different key than in `before`
 * (a key removed or beats reordered): a bulge measured on the old segment would land on another one.
 */
export function keepBends(before: PathKey[], after: PathKey[]): PathKey[] {
  const from = new Map(before.map((k, i) => [k.beatId, before[i - 1]?.beatId]));
  return after.map((k, i) => {
    if (k.bend === undefined || from.get(k.beatId) === after[i - 1]?.beatId) return k;
    const { bend: _b, ...rest } = k;
    return rest;
  });
}

export function removePathKey(scene: Scene, actorId: Id, beatId: Id): Scene {
  return mapMover(scene, actorId, (a) => {
    const { path, ...rest } = a;
    const left = keepBends(path ?? [], (path ?? []).filter((k) => k.beatId !== beatId));
    return (left.length > 0 ? { ...rest, path: left } : rest) as typeof a; // no empty "path": [] in the file
  });
}

/** Who an actor plays the scene with: their 180° axis mate, else the nearest principal on the same level. */
export function partnerOf(scene: Scene, id: Id): Actor | undefined {
  const a = scene.actors.find((x) => x.id === id);
  if (!a) return undefined;
  const mateId = scene.groups.find((g) => g.axis?.includes(id))?.axis?.find((m) => m !== id);
  const p = a.transform.pos;
  const others = scene.actors.filter((x) => x.id !== id && x.role === 'principal' && x.transform.levelId === a.transform.levelId);
  const dist = (x: Actor) => Math.hypot(x.transform.pos.x - p.x, x.transform.pos.y - p.y);
  return scene.actors.find((x) => x.id === mateId) ?? others.sort((x, y) => dist(x) - dist(y))[0];
}

