/**
 * Focus and depth of field per camera. Focus distance is manual (`Camera.focusDistance`)
 * or follows the aim point; DOF comes from optics with the CoC of the camera's sensor mode.
 */
import type { Camera, FocusMark, Id, Scene, Vec2 } from './types';
import { aimPoint, cameraRot, sensorModeOf, shotInfo } from './camera';
import { circleOfConfusion, depthOfField, type DepthOfField } from './optics';

/** Default eye height when an actor has none (and for focus marks, which stand for "an actor here"). */
export const EYE_HEIGHT = 1.6;

const elevation = (scene: Scene, levelId: Id) => scene.levels.find((l) => l.id === levelId)?.elevation ?? 0;

/** Height of what the camera focuses on (eyes of the aimed actor, average for a group); null for a point or no aim. */
function aimHeight(scene: Scene, cam: Camera): number | null {
  const t = cam.target;
  const eyes = (ids: Id[]) => scene.actors.filter((a) => ids.includes(a.id)).map((a) => elevation(scene, a.transform.levelId) + (a.eyeHeight ?? EYE_HEIGHT));
  const zs = t.kind === 'actor' ? eyes([t.id]) : t.kind === 'group' ? eyes(scene.groups.find((g) => g.id === t.id)?.members ?? []) : [];
  return zs.length > 0 ? zs.reduce((a, b) => a + b, 0) / zs.length : null;
}

/** Manual focus distance, else lens-to-eyes distance (plan distance with the height difference); null when neither exists. */
export function focusDistanceOf(scene: Scene, cam: Camera): number | null {
  if (cam.focusDistance !== undefined) return cam.focusDistance;
  const d = shotInfo(scene, cam)?.distance;
  if (d === undefined) return null;
  const z = aimHeight(scene, cam);
  return z === null ? d : Math.hypot(d, elevation(scene, cam.transform.levelId) + cam.height - z);
}

/**
 * Focus at beat time `t` (0 = first beat, fractions = between beats, as in playback).
 * Marks tied to beats drive it: focus holds the previous mark and pulls to the next one while moving into that beat.
 * Without beat marks it is the camera's normal focus.
 */
export function focusPullAt(scene: Scene, cam: Camera, t: number): number | null {
  const order = [...scene.beats].sort((a, b) => a.index - b.index).map((b) => b.id);
  const keys = (cam.focusMarks ?? [])
    .flatMap((m) => (m.beatId && order.includes(m.beatId) ? [{ i: order.indexOf(m.beatId), d: markDistance(cam, m) }] : []))
    .sort((a, b) => a.i - b.i);
  if (keys.length === 0) return focusDistanceOf(scene, cam);
  const next = keys.findIndex((k) => k.i >= t);
  if (next === 0) return keys[0]!.d;
  if (next < 0) return keys.at(-1)!.d;
  const a = keys[next - 1]!;
  const b = keys[next]!;
  const f = Math.min(Math.max(t - (b.i - 1), 0), 1); // the pull happens in the last beat before the mark
  return a.d + (b.d - a.d) * f;
}

/** Depth of field at the camera's focus, or at `focus` when given (a pull in progress). */
export function cameraDof(scene: Scene, cam: Camera, focus?: number | null): DepthOfField | null {
  const d = focus ?? focusDistanceOf(scene, cam);
  if (d === null || d <= 0) return null;
  const m = sensorModeOf(cam, scene);
  return depthOfField(cam.lens.focal, cam.tStop, d, circleOfConfusion(m.widthMm, m.heightMm));
}

/** True when focus is set by hand and the aimed subject sits outside the sharp zone. */
export function subjectSoft(scene: Scene, cam: Camera): boolean {
  if (cam.focusDistance === undefined) return false;
  const info = shotInfo(scene, cam);
  const dof = cameraDof(scene, cam);
  return !!info && !!dof && (info.distance < dof.near || info.distance > dof.far);
}

/** Live distance from the lens to eyes at a mark (eye height 1.6 m on the camera's level); the stored `distance` is only a snapshot. */
export function markDistance(cam: Camera, m: FocusMark): number {
  return Math.hypot(m.pos.x - cam.transform.pos.x, m.pos.y - cam.transform.pos.y, cam.height - EYE_HEIGHT);
}

function mapMarks(scene: Scene, camId: Id, fn: (marks: FocusMark[], cam: Camera) => FocusMark[]): Scene {
  return {
    ...scene,
    cameras: scene.cameras.map((c) => {
      if (c.id !== camId) return c;
      const marks = fn(c.focusMarks ?? [], c);
      const { focusMarks: _m, ...rest } = c;
      return marks.length > 0 ? { ...rest, focusMarks: marks } : rest;
    }),
  };
}

function nextMarkId(marks: FocusMark[]): Id {
  let i = 1;
  while (marks.some((m) => m.id === `m${i}`)) i++;
  return `m${i}`;
}

export function addFocusMark(scene: Scene, camId: Id, pos: Vec2, beatId?: Id): Scene {
  return mapMarks(scene, camId, (marks, cam) => {
    const m: FocusMark = { id: nextMarkId(marks), pos, distance: 0 };
    if (beatId) m.beatId = beatId;
    m.distance = markDistance(cam, m);
    return [...marks, m];
  });
}

/** Mark at the current focus distance along the camera's facing. */
export function addMarkAtFocus(scene: Scene, camId: Id, beatId?: Id): Scene {
  const cam = scene.cameras.find((c) => c.id === camId);
  if (!cam) return scene;
  const aim = aimPoint(scene, cam);
  if (aim && cam.focusDistance === undefined) return addFocusMark(scene, camId, aim, beatId);
  const d = focusDistanceOf(scene, cam) ?? 2;
  const rot = cameraRot(scene, cam);
  return addFocusMark(scene, camId, { x: cam.transform.pos.x + Math.cos(rot) * d, y: cam.transform.pos.y + Math.sin(rot) * d }, beatId);
}

export function moveFocusMark(scene: Scene, camId: Id, markId: Id, pos: Vec2): Scene {
  return mapMarks(scene, camId, (marks, cam) => marks.map((m) => (m.id === markId ? { ...m, pos, distance: markDistance(cam, { ...m, pos }) } : m)));
}

export function updateFocusMark(scene: Scene, camId: Id, markId: Id, patch: { note?: string; beatId?: Id }): Scene {
  return mapMarks(scene, camId, (marks) =>
    marks.map((m) => {
      if (m.id !== markId) return m;
      const { note: _n, beatId: _b, ...rest } = m;
      const note = 'note' in patch ? patch.note : m.note;
      const beatId = 'beatId' in patch ? patch.beatId : m.beatId;
      return { ...rest, ...(note ? { note } : {}), ...(beatId ? { beatId } : {}) };
    }),
  );
}

export function removeFocusMark(scene: Scene, camId: Id, markId: Id): Scene {
  return mapMarks(scene, camId, (marks) => marks.filter((m) => m.id !== markId));
}

/** One mark per path key of the aimed actor (beats that already have a mark are skipped). */
export function marksFromPath(scene: Scene, camId: Id): Scene {
  const cam = scene.cameras.find((c) => c.id === camId);
  const t = cam?.target;
  const actor = t?.kind === 'actor' ? scene.actors.find((a) => a.id === t.id) : undefined;
  if (!cam || !actor?.path) return scene;
  let s = scene;
  for (const k of actor.path) {
    const marks = s.cameras.find((c) => c.id === camId)?.focusMarks ?? [];
    if (!marks.some((m) => m.beatId === k.beatId)) s = addFocusMark(s, camId, k.pos, k.beatId);
  }
  return s;
}

/** Feet and whole inches, the way a US focus puller marks the barrel: 2.74 m → 9' 0". */
export function feetInches(m: number): string {
  const inches = Math.round(m / 0.0254);
  return `${Math.floor(inches / 12)}' ${inches % 12}"`;
}

/** A focus distance for display; data always stays in metres. */
export function formatFocus(m: number, imperial: boolean): string {
  return imperial ? feetInches(m) : `${m.toFixed(2)} m`;
}
