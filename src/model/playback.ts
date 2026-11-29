/**
 * Beat playback: where every actor stands at a continuous beat time `t`
 * (0 = first beat, 1 = second…). Pure view — the scene's data is never changed by playing.
 * At a beat an actor stands on its key for that beat, or the last earlier key, or its plan position.
 */
import type { Camera, CameraAttach, Id, PathKey, Scene, Transform, Vec2 } from './types';
import { aimPoint, attachedTransform, attachFor, cameraRot, setCameraAttach, setCameraRot, setMoveType, syncAttached } from './camera';
import { partnerOf, setPathBend, setPathKey } from './actors';
import { lightStateAt } from './lights';
import { findTransform, moveMany, setTransform, type TransformPatch } from './scene';
import { arcPoint, arcTangent, bendFromPoint } from './arc';

/** Anything that walks a path: an actor or a single extra. */
type Mover = { transform: Transform; path?: PathKey[] };

/** Fraction of each move at the end used to turn from the walking direction to the key's facing. */
const SETTLE = 0.25;

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const angleLerp = (a: number, b: number, f: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;

/** Position and facing the actor holds at beat number `i` (0-based, in beat order). */
function restAt(scene: Scene, actor: Mover, i: number): { pos: Vec2; rot: number } {
  const order = [...scene.beats].sort((a, b) => a.index - b.index).map((b) => b.id);
  let pos = actor.transform.pos;
  let rot = actor.transform.rot;
  for (const k of actor.path ?? []) {
    const at = order.indexOf(k.beatId);
    if (at < 0 || at > i) continue;
    pos = k.pos;
    rot = k.rot ?? rot;
  }
  return { pos, rot };
}

/**
 * Position and facing at beat time `t`, eased between beats. People (`walking`) turn into the walking direction
 * and back; cameras and lights glide, their facing easing straight from one key to the next.
 */
export function actorPoseAt(scene: Scene, actor: Mover, t: number, walking = true): { pos: Vec2; rot: number } {
  const last = Math.max(0, scene.beats.length - 1);
  const tt = Math.min(Math.max(t, 0), last);
  const i = Math.floor(tt);
  const f = tt - i;
  const a = restAt(scene, actor, i);
  if (f === 0 || i >= last) return a;
  const b = restAt(scene, actor, i + 1);
  const sorted = [...scene.beats].sort((x, y) => x.index - y.index);
  const next = sorted[i + 1]?.id;
  // Only a key in this very beat bends the move into it, and never the path's first key (no segment, no handle).
  const first = sorted.find((x) => actor.path?.some((k) => k.beatId === x.id))?.id;
  const bend = next === first ? 0 : (actor.path?.find((k) => k.beatId === next)?.bend ?? 0);
  const pos = arcPoint(a.pos, b.pos, bend, ease(f));
  const dist = Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y);
  if (dist < 1e-3 || !walking) return { pos, rot: angleLerp(a.rot, b.rot, ease(f)) };
  const walk = arcTangent(a.pos, b.pos, bend, ease(f));
  // Turn into the walking direction at the start, back to the key's facing at the end.
  const rot = f < SETTLE ? angleLerp(a.rot, walk, f / SETTLE) : f > 1 - SETTLE ? angleLerp(walk, b.rot, (f - (1 - SETTLE)) / SETTLE) : walk;
  return { pos, rot };
}

/** The scene posed at beat time `t`: actors and single extras moved; props they hold and cameras aimed at them follow (derived). */
export function poseAt(scene: Scene, t: number): Scene {
  if (scene.beats.length === 0) return scene;
  const posed = posedActors(scene, t);
  return withFollow(scene, posed);
}

/** The scene posed through the whole take, `perBeat` times a beat, end included (just the scene when it has no beats). */
export function takeSamples(scene: Scene, perBeat = 4): Scene[] {
  if (scene.beats.length === 0) return [scene];
  return Array.from({ length: scene.beats.length * perBeat + 1 }, (_, i) => poseAt(scene, i / perBeat));
}

/** Actors, extras and path-travelling cameras at beat time `t` (follow cameras not applied yet). */
function posedActors(scene: Scene, t: number): Scene {
  const actors = scene.actors.map((a) => {
    if (!a.path?.length) return a;
    const { pos, rot } = actorPoseAt(scene, a, t);
    return { ...a, transform: { ...a.transform, pos, rot } };
  });
  return {
    ...scene,
    actors,
    extras: scene.extras.map((x) => {
      if (!x.path?.length || !x.transform) return x;
      const { pos, rot } = actorPoseAt(scene, { transform: x.transform, path: x.path }, t);
      return { ...x, transform: { ...x.transform, pos, rot } };
    }),
    // A moving camera glides between its keys; aimed, it keeps tracking its target, free, it turns to the keyed facing.
    cameras: scene.cameras.map((c) => {
      const rider = isAttached(c) ? actors.find((a) => a.id === c.attach.actorId) : undefined;
      if (rider) return { ...c, transform: attachedTransform(rider.transform, c as Camera & { attach: CameraAttach }) };
      if (!c.move?.path?.length) return c;
      const { pos, rot } = actorPoseAt(scene, { transform: c.transform, path: c.move.path }, t, false);
      return { ...c, transform: { ...c.transform, pos, rot } };
    }),
    // Lights glide like cameras and take their cue values (on, level, colour) for the moment shown.
    lights: scene.lights.map((l) => {
      const { pos, rot } = l.path?.length ? actorPoseAt(scene, l, t, false) : l.transform;
      const st = lightStateAt(scene, l, t);
      return { ...l, transform: { ...l.transform, pos, rot }, on: st.on, intensity: st.intensity, colorTempK: st.colorTempK };
    }),
  };
}

/** A follow camera (move "follow", aimed at an actor or group, no path of its own) rides along with what it aims at. */
const isFollow = (c: Camera) => !c.attach && c.move?.type === 'follow' && !c.move.path?.length && (c.target.kind === 'actor' || c.target.kind === 'group');

/** Attached to an actor (rides with them, keyed by nothing of its own). */
const isAttached = (c: Camera): c is Camera & { attach: CameraAttach } => !!c.attach;

/** Where the follow camera's subject faces (mean facing of a group's members); undefined when nobody is there. */
function subjectHeading(posed: Scene, c: Camera): number | undefined {
  const t = c.target;
  const ids = t.kind === 'actor' ? [t.id] : t.kind === 'group' ? (posed.groups.find((g) => g.id === t.id)?.members ?? []) : [];
  const rots = posed.actors.filter((a) => ids.includes(a.id)).map((a) => a.transform.rot);
  if (rots.length === 0) return undefined;
  return Math.atan2(rots.reduce((s, r) => s + Math.sin(r), 0), rots.reduce((s, r) => s + Math.cos(r), 0));
}

const rotate = (v: Vec2, a: number): Vec2 => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });

/**
 * How a follow camera's placed position maps into the posed scene: the subject's aim point then and now, and (frame "walk")
 * how far the subject has turned since the first beat. Placed `p` shows at `now + rotate(p - then, turn)`.
 */
function followFrame(scene: Scene, posed: Scene, c: Camera): { then: Vec2; now: Vec2; turn: number } {
  const first = scene.beats.length ? posedActors(scene, 0) : scene;
  const then = aimPoint(first, c);
  const now = aimPoint(posed, c);
  if (!then || !now) return { then: { x: 0, y: 0 }, now: { x: 0, y: 0 }, turn: 0 };
  const h0 = c.move?.frame === 'walk' ? subjectHeading(first, c) : undefined;
  const h = h0 === undefined ? undefined : subjectHeading(posed, c);
  return { then, now, turn: h0 === undefined || h === undefined ? 0 : h - h0 };
}

const followPos = (f: ReturnType<typeof followFrame>, p: Vec2): Vec2 => {
  const o = rotate({ x: p.x - f.then.x, y: p.y - f.then.y }, f.turn);
  return { x: f.now.x + o.x, y: f.now.y + o.y };
};

/** Follow cameras keep the offset they have in the first beat (where they are placed), so they track with the walk (and turn with it, frame "walk"). */
function withFollow(scene: Scene, posed: Scene): Scene {
  if (!posed.cameras.some(isFollow)) return posed;
  return {
    ...posed,
    cameras: posed.cameras.map((c) => {
      if (!isFollow(c)) return c;
      const pos = followPos(followFrame(scene, posed, c), c.transform.pos);
      return pos.x !== c.transform.pos.x || pos.y !== c.transform.pos.y ? { ...c, transform: { ...c.transform, pos } } : c;
    }),
  };
}

/** Position of a beat in play order (0 = first), or -1 when there is no such beat. */
export function beatIndex(scene: Scene, beatId: Id | null): number {
  return beatId ? [...scene.beats].sort((a, b) => a.index - b.index).findIndex((b) => b.id === beatId) : -1;
}

/** The scene as it stands at a beat: what the plan, inspector and shot list show while that beat is picked. Null = as placed. */
export function poseAtBeat(scene: Scene, beatId: Id | null): Scene {
  const i = beatIndex(scene, beatId);
  return i < 0 ? scene : poseAt(scene, i);
}

/** Where a new QTE / Choice marker goes: just below the player character at beat time `t`, else `fallback`. */
export function momentSpot(scene: Scene, t: number, fallback: Vec2): Vec2 {
  const player = scene.actors.find((a) => a.id === scene.game?.playerActorId);
  if (!player) return fallback;
  const { pos } = actorPoseAt(scene, player, t);
  return { x: pos.x, y: pos.y + 0.8 };
}

/** Things whose place is keyed per beat: actors, single extras, cameras (follow cameras ride along instead) and lights. */
function moverOf(scene: Scene, id: Id): Mover | undefined {
  return (
    scene.actors.find((a) => a.id === id) ??
    scene.extras.find((x): x is typeof x & { transform: Transform } => x.id === id && !!x.transform && !x.area) ??
    scene.cameras.filter((c) => c.id === id && !isFollow(c) && !c.attach).map((c) => ({ transform: c.transform, path: c.move?.path }))[0] ??
    scene.lights.find((l) => l.id === id)
  );
}

export interface BeatMover {
  id: Id;
  /** Role colour on the timeline: actors and extras (cyan), cameras and lights (sodium). */
  kind: 'actor' | 'camera' | 'light';
  name: string;
}

/**
 * Who moves during each beat: from the beat's start to the next beat's start (where the walk to the next key happens).
 * Compared on the posed scene, so follow cameras and light fades count too. The last beat holds, so it has nobody.
 */
export function moversByBeat(scene: Scene): Map<Id, BeatMover[]> {
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  const poses = beats.map((_, i) => poseAt(scene, i));
  const moved = (a?: { pos: { x: number; y: number }; rot: number }, b?: { pos: { x: number; y: number }; rot: number }) =>
    !!a && !!b && (Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) > 0.01 || Math.abs(Math.atan2(Math.sin(a.rot - b.rot), Math.cos(a.rot - b.rot))) > 0.01);
  const out = new Map<Id, BeatMover[]>();
  beats.forEach((b, i) => {
    const p = poses[i]!;
    const q = poses[i + 1];
    if (!q) return out.set(b.id, []);
    out.set(b.id, [
      ...p.actors.filter((a) => moved(a.transform, q.actors.find((x) => x.id === a.id)?.transform)).map((a) => ({ id: a.id, kind: 'actor' as const, name: a.name })),
      ...p.extras.filter((e) => moved(e.transform, q.extras.find((x) => x.id === e.id)?.transform)).map((e) => ({ id: e.id, kind: 'actor' as const, name: e.label })),
      ...p.cameras.filter((c) => moved(c.transform, q.cameras.find((x) => x.id === c.id)?.transform)).map((c) => ({ id: c.id, kind: 'camera' as const, name: c.id })),
      ...p.lights
        .filter((l) => {
          const n = q.lights.find((x) => x.id === l.id);
          return moved(l.transform, n?.transform) || (!!n && (n.on !== l.on || n.intensity !== l.intensity || n.colorTempK !== l.colorTempK));
        })
        .map((l) => ({ id: l.id, kind: 'light' as const, name: l.label ?? l.id })),
    ]);
  });
  return out;
}

/** Beats where this actor, single extra, camera or light has its own key or light cue (timeline marks). */
export const keyedBeats = (scene: Scene, id: Id): Id[] => [
  ...new Set([...(moverOf(scene, id)?.path?.map((k) => k.beatId) ?? []), ...(scene.lights.find((l) => l.id === id)?.cues?.map((c) => c.beatId) ?? [])]),
];

/**
 * Drag the bend handle of the segment arriving at this key to `p`: the arc's apex follows the drag (near the line =
 * straight). A camera with no move of its own is labelled arc L / arc R: the subject sits inside the arc, so with
 * the apex on the left the camera travels to its own left.
 */
export function bendPathAt(scene: Scene, id: Id, beatId: Id, p: Vec2): Scene {
  const path = moverOf(scene, id)?.path ?? [];
  const k = path.findIndex((x) => x.beatId === beatId);
  if (k < 1) return scene;
  return withBend(scene, id, beatId, bendFromPoint(path[k - 1]!.pos, path[k]!.pos, p));
}

/** Alt+click on the bend handle: the segment arriving at this key is straight again. */
export const straightenPathAt = (scene: Scene, id: Id, beatId: Id): Scene => withBend(scene, id, beatId, 0);

/** Move types the bend handle may set; any other the user chose stays. */
const AUTO_MOVES = [undefined, 'static', 'arc L', 'arc R'];

/** Set the bend; a camera with an automatic move type is relabelled from its bends (none left = static). */
function withBend(scene: Scene, id: Id, beatId: Id, bend: number): Scene {
  const s = setPathBend(scene, id, beatId, bend);
  const cam = s.cameras.find((c) => c.id === id);
  if (!cam || !AUTO_MOVES.includes(cam.move?.type)) return s;
  const other = cam.move?.path?.find((x, i) => i > 0 && x.beatId !== beatId && x.bend)?.bend ?? 0;
  const b = bend || other;
  return setMoveType(s, id, b > 0 ? 'arc L' : b < 0 ? 'arc R' : 'static');
}

/**
 * Auto-key: move or turn something while a beat is picked. Movers get (or change) their key for that beat,
 * so earlier beats keep their places; on the first beat without its own key the placed position moves instead.
 * Anything else, and every edit with no beat picked, moves as placed. Camera turns go through turnCameraInBeat.
 */
export function setTransformInBeat(scene: Scene, id: Id, patch: TransformPatch, beatId: Id | null): Scene {
  const i = beatIndex(scene, beatId);
  const m = moverOf(scene, id);
  const isCam = scene.cameras.some((c) => c.id === id);
  const cam = scene.cameras.find((c) => c.id === id);
  // An attached camera moved or turned by hand: it stays attached, at its new place relative to the actor as they stand now.
  if (cam?.attach) {
    const posed = poseAtBeat(scene, beatId);
    const actor = posed.actors.find((a) => a.id === cam.attach!.actorId);
    const now = posed.cameras.find((c) => c.id === id)!.transform;
    if (actor) return syncAttached(setCameraAttach(scene, id, attachFor(actor.id, actor.transform, { ...now, pos: patch.pos ?? now.pos, rot: patch.rot ?? now.rot })));
  }
  // A follow camera is not keyed: its placed position moves so that it shows where it was dropped in this beat.
  if (cam && isFollow(cam) && patch.pos && i >= 0) {
    const f = followFrame(scene, poseAt(scene, i), cam);
    return setTransform(scene, id, { ...patch, pos: followPos({ then: f.now, now: f.then, turn: -f.turn }, patch.pos) });
  }
  if (!m || i < 0 || (i === 0 && !m.path?.some((k) => k.beatId === beatId)) || (isCam && !patch.pos)) return setTransform(scene, id, patch);
  const now = actorPoseAt(scene, m, i);
  return setPathKey(scene, id, beatId!, patch.pos ?? now.pos, isCam ? undefined : patch.rot);
}

/**
 * Turn a camera by hand while a beat is picked: it stops tracking (free camera) and the turn is keyed for that beat,
 * so it pans from its facing in the beat before. The first beat without its own key turns the placed camera instead.
 */
export function turnCameraInBeat(scene: Scene, id: Id, rot: number, beatId: Id | null): Scene {
  const cam = scene.cameras.find((c) => c.id === id);
  if (cam?.attach) return setTransformInBeat(setCameraRot(scene, id, rot), id, { rot }, beatId);
  const i = beatIndex(scene, beatId);
  if (!cam || i < 0 || isFollow(cam) || (i === 0 && !cam.move?.path?.some((k) => k.beatId === beatId))) return setCameraRot(scene, id, rot);
  // Freeing it keeps where it looked in the first beat, so the beats before this one barely change.
  const first = poseAt(scene, 0);
  const s = setCameraRot(scene, id, cameraRot(first, first.cameras.find((c) => c.id === id)!));
  const now = actorPoseAt(scene, { transform: cam.transform, path: cam.move?.path }, i, false);
  return setPathKey(s, id, beatId!, now.pos, rot);
}

/**
 * Face partner (F): turn the actor toward the other end of their 180° axis, else the nearest principal on the level.
 * With a beat picked it uses where both stand in that beat and keys the turn there (see setTransformInBeat).
 * Same scene if there is nobody.
 */
export function facePartnerInBeat(scene: Scene, id: Id, beatId: Id | null): Scene {
  const posed = poseAtBeat(scene, beatId);
  const a = posed.actors.find((x) => x.id === id);
  const partner = partnerOf(posed, id);
  if (!a || !partner) return scene;
  const [p, q] = [a.transform.pos, partner.transform.pos];
  return setTransformInBeat(scene, id, { rot: Math.atan2(q.y - p.y, q.x - p.x) }, beatId);
}

/** Drag a multi-selection while a beat is picked: movers are keyed (see setTransformInBeat), the rest moves as placed. */
export function moveManyInBeat(scene: Scene, ids: Id[], d: Vec2, beatId: Id | null): Scene {
  // Attached cameras ride with their actor; dragged without them, they take a new place relative to the actor.
  const shown = poseAtBeat(scene, beatId);
  let s = scene;
  for (const c of scene.cameras.filter((x) => x.attach && ids.includes(x.id) && !ids.includes(x.attach.actorId))) {
    const t = shown.cameras.find((x) => x.id === c.id)!.transform;
    s = setTransformInBeat(s, c.id, { pos: { x: t.pos.x + d.x, y: t.pos.y + d.y } }, beatId);
  }
  ids = ids.filter((id) => !scene.cameras.some((c) => c.id === id && c.attach));
  const i = beatIndex(scene, beatId);
  if (i < 0) return syncAttached(moveMany(s, ids, d));
  const posed = poseAt(scene, i);
  const placed: Id[] = [];
  for (const id of ids) {
    const m = moverOf(scene, id);
    const t = findTransform(posed, id);
    if (m && t && !(i === 0 && !m.path?.some((k) => k.beatId === beatId))) s = setTransformInBeat(s, id, { pos: { x: t.pos.x + d.x, y: t.pos.y + d.y } }, beatId);
    else placed.push(id);
  }
  return syncAttached(moveMany(s, placed, d));
}

/**
 * Attach a camera to an actor where both stand in the picked beat (null = as placed): from then on it rides with them,
 * turning round them as they turn. Its own travel keys are dropped (it has no path of its own while attached).
 */
export function attachCamera(scene: Scene, camId: Id, actorId: Id, beatId: Id | null): Scene {
  const posed = poseAtBeat(scene, beatId);
  const actor = posed.actors.find((a) => a.id === actorId);
  const cam = posed.cameras.find((c) => c.id === camId);
  if (!actor || !cam) return scene;
  const s = setCameraAttach(scene, camId, attachFor(actorId, actor.transform, { ...cam.transform, rot: cameraRot(posed, cam) }));
  const withoutPath = {
    ...s,
    cameras: s.cameras.map((c) => {
      if (c.id !== camId || !c.move?.path) return c;
      const { path: _p, ...move } = c.move;
      return { ...c, move };
    }),
  };
  return syncAttached(withoutPath);
}

/** Detach: the camera stays where it stands in the picked beat (null = as placed), in every beat. */
export function detachCamera(scene: Scene, camId: Id, beatId: Id | null): Scene {
  const now = poseAtBeat(scene, beatId).cameras.find((c) => c.id === camId);
  if (!now?.attach) return scene;
  return setTransform(setCameraAttach(scene, camId, null), camId, { pos: now.transform.pos, rot: now.transform.rot });
}

/** One ghost (ghosting, a.k.a. onion skin): where something stood in the beat before or after the picked one. */
export interface Ghost {
  id: Id;
  kind: 'actor' | 'extra' | 'camera';
  when: 'prev' | 'next';
  /** The beat's own number (B2 → 2). */
  beat: number;
  pos: Vec2;
  rot: number;
  /** Where it stands in the picked beat, for the line between. */
  now: Vec2;
  levelId: Id;
}

/** Ghosts in the beat before and after `beatId` of everything that moves or turns between them. */
export function ghostsAt(scene: Scene, beatId: Id | null): Ghost[] {
  const i = beatIndex(scene, beatId);
  if (i < 0) return [];
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  const movers: Array<{ id: Id; kind: Ghost['kind']; m: Mover }> = [
    ...scene.actors.filter((a) => a.path?.length).map((a) => ({ id: a.id, kind: 'actor' as const, m: a })),
    ...scene.extras.flatMap((x) => (x.transform && x.path?.length ? [{ id: x.id, kind: 'extra' as const, m: { transform: x.transform, path: x.path } }] : [])),
    ...scene.cameras.flatMap((c) => (c.move?.path?.length ? [{ id: c.id, kind: 'camera' as const, m: { transform: c.transform, path: c.move.path } }] : [])),
  ];
  const ghosts: Ghost[] = [];
  for (const { id, kind, m } of movers) {
    const now = actorPoseAt(scene, m, i);
    for (const [j, when] of [[i - 1, 'prev'], [i + 1, 'next']] as const) {
      if (j < 0 || j >= beats.length) continue;
      const p = actorPoseAt(scene, m, j);
      const moved = Math.hypot(p.pos.x - now.pos.x, p.pos.y - now.pos.y) > 1e-3 || Math.abs(Math.atan2(Math.sin(p.rot - now.rot), Math.cos(p.rot - now.rot))) > 1e-3;
      if (moved) ghosts.push({ id, kind, when, beat: beats[j]!.index, pos: p.pos, rot: p.rot, now: now.pos, levelId: m.transform.levelId });
    }
  }
  return ghosts;
}

