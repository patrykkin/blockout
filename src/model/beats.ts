import type { Beat, Id, PathKey, Scene } from './types';
import { forgetInGame } from './game';
import { keepBends } from './actors';

/** New beat after the last one: B{n+1}, unused id "b{n}". */
export function addBeat(scene: Scene, label = ''): { scene: Scene; id: Id } {
  let i = 1;
  while (scene.beats.some((b) => b.id === `b${i}`)) i++;
  const index = Math.max(0, ...scene.beats.map((b) => b.index)) + 1;
  const beat: Beat = { id: `b${i}`, index, label: label || `Beat ${index}` };
  return { scene: { ...scene, beats: [...scene.beats, beat] }, id: beat.id };
}

export function renameBeat(scene: Scene, id: Id, label: string): Scene {
  return { ...scene, beats: scene.beats.map((b) => (b.id === id ? { ...b, label } : b)) };
}

/** Beats in play order. */
const ordered = (scene: Scene) => [...scene.beats].sort((a, b) => a.index - b.index);

/** Keep path keys in beat order (the file stays readable and diffs stay small). */
function sortPaths(scene: Scene): Scene {
  const order = new Map(scene.beats.map((b) => [b.id, b.index]));
  const sort = (path: PathKey[]) => keepBends(path, [...path].sort((x, y) => (order.get(x.beatId) ?? 0) - (order.get(y.beatId) ?? 0)));
  return {
    ...scene,
    actors: scene.actors.map((a) => (a.path ? { ...a, path: sort(a.path) } : a)),
    extras: scene.extras.map((e) => (e.path ? { ...e, path: sort(e.path) } : e)),
    cameras: scene.cameras.map((c) => (c.move?.path ? { ...c, move: { ...c.move, path: sort(c.move.path) } } : c)),
  };
}

/** Swap a beat with its neighbour in play order (dir -1 = earlier, +1 = later). Path keys follow. */
export function moveBeat(scene: Scene, id: Id, dir: -1 | 1): Scene {
  const beats = ordered(scene);
  const i = beats.findIndex((b) => b.id === id);
  const other = beats[i + dir];
  if (i < 0 || !other) return scene;
  const a = beats[i]!;
  const swapped = scene.beats.map((b) => (b.id === a.id ? { ...b, index: other.index } : b.id === other.id ? { ...b, index: a.index } : b));
  return sortPaths({ ...scene, beats: swapped });
}

/**
 * Remove a beat and every reference to it; the rest are renumbered B1…Bn. The last beat stays.
 * Path keys, prop states and QTEs of the beat go; focus marks stay but lose their beat;
 * groups and branches drop it (a group left with no beats is active in all beats again).
 */
export function deleteBeat(scene: Scene, id: Id): Scene {
  if (scene.beats.length <= 1 || !scene.beats.some((b) => b.id === id)) return scene;
  const index = new Map(ordered(scene).filter((b) => b.id !== id).map((b, i) => [b.id, i + 1]));
  const drop = (path: PathKey[]) => keepBends(path, path.filter((k) => k.beatId !== id));
  const dropKey = <T extends { path?: PathKey[] }>(o: T): T => (o.path ? { ...o, path: drop(o.path) } : o);
  let next: Scene = {
    ...scene,
    beats: scene.beats.filter((b) => b.id !== id).map((b) => ({ ...b, index: index.get(b.id)! })),
    actors: scene.actors.map(dropKey),
    extras: scene.extras.map((e) => {
      const out = dropKey(e);
      if (out.startBeatId !== id) return out;
      const { startBeatId: _s, ...rest } = out;
      return rest;
    }),
    props: scene.props.map((p) => {
      let out = p;
      if (p.states && id in p.states) {
        const { [id]: _old, ...states } = p.states;
        out = { ...out, states };
      }
      if (p.holders && id in p.holders) {
        const { [id]: _old, ...holders } = p.holders;
        out = { ...out, holders };
      }
      return out;
    }),
    cameras: scene.cameras.map((c) => ({
      ...c,
      ...(c.focusMarks ? { focusMarks: c.focusMarks.map((m) => (m.beatId === id ? (({ beatId: _b, ...rest }) => rest)(m) : m)) } : {}),
      ...(c.move?.path ? { move: { ...c.move, path: drop(c.move.path) } } : {}),
    })),
    groups: scene.groups.map((g) => (g.beatIds.includes(id) ? { ...g, beatIds: g.beatIds.filter((b) => b !== id) } : g)),
  };
  const g = scene.game;
  if (g) {
    for (const q of [...g.qtes, ...(g.choices ?? [])]) if (q.beatId === id) next = forgetInGame(next, q.id);
    const game = next.game!;
    next = {
      ...next,
      game: {
        ...game,
        qtes: game.qtes.map((q) => (q.success.goToBeatId === id ? { ...q, success: (({ goToBeatId: _g, ...rest }) => rest)(q.success) } : q)),
        ...(game.choices ? { choices: game.choices.map((c) => (c.goToBeatId === id ? (({ goToBeatId: _g, ...rest }) => rest)(c) : c)) } : {}),
        ...(game.branches
          ? { branches: game.branches.map((b) => (({ rejoinBeatId, ...rest }) => ({ ...rest, ...(rejoinBeatId && rejoinBeatId !== id ? { rejoinBeatId } : {}), beatIds: b.beatIds.filter((x) => x !== id) }))(b)) }
          : {}),
      },
    };
    if (next.game!.skippableFromBeatId === id) delete next.game!.skippableFromBeatId;
  }
  return next;
}

/** Beat timing in seconds; undefined clears a value. Negative values are not stored. */
export function setBeatTiming(scene: Scene, id: Id, patch: { start?: number; duration?: number }): Scene {
  return {
    ...scene,
    beats: scene.beats.map((b) => {
      if (b.id !== id) return b;
      const out: Beat = { ...b };
      for (const k of ['start', 'duration'] as const) {
        if (!(k in patch)) continue;
        const v = patch[k];
        if (v === undefined || !Number.isFinite(v) || v < 0) delete out[k];
        else out[k] = v;
      }
      return out;
    }),
  };
}
