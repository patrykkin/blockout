import type { Camera, CameraAttach, CameraTarget, Id, RigDef, Scene, SensorDef, SensorMode, Transform, Vec2 } from './types';
import { cropToAspect, fovH, fovV, frameSizeAt, shotSize } from './optics';
import { RIGS, SENSORS } from './defaults';
import { arcLength } from './arc';

// Sensors and rigs: shipped defaults, plus the project's own ones the scene carries (`Scene.sensors` / `rigs`).
/** What optics need from the scene: the delivery aspect and the project sensors its cameras use. */
type Optics = Pick<Scene, 'aspect' | 'sensors'>;

/** The camera's sensor: one the scene carries (a project's own), else a shipped one, else the first shipped. */
export function sensorOf(cam: Camera, scene?: Optics): SensorDef {
  return scene?.sensors?.find((s) => s.id === cam.sensorId) ?? SENSORS.find((s) => s.id === cam.sensorId) ?? SENSORS[0]!;
}

export function sensorModeOf(cam: Camera, scene?: Optics): SensorMode {
  const sensor = sensorOf(cam, scene);
  return sensor.modes.find((m) => m.id === cam.sensorModeId) ?? sensor.modes[0] ?? SENSORS[0]!.modes[0]!;
}

/** The camera's rig definition (the scene's own copy first), or undefined for an unknown id. */
export function rigOf(cam: Camera, scene?: Pick<Scene, 'rigs'>): RigDef | undefined {
  return scene?.rigs?.find((r) => r.id === cam.rig.rigId) ?? RIGS.find((r) => r.id === cam.rig.rigId);
}

/** Horizontal / vertical field of view; with a delivery `aspect` the frame is cropped from the (desqueezed) sensor. */
export function cameraFov(cam: Camera, scene?: Optics): { h: number; v: number } {
  const m = sensorModeOf(cam, scene);
  const { w, h } = cropToAspect(m.widthMm * cam.lens.squeeze, m.heightMm, scene?.aspect);
  return { h: fovH(w, cam.lens.focal), v: fovV(h, cam.lens.focal) };
}

/** What the camera is aimed at on the plan: actor, centre of a group's actors, or a point. */
export function aimPoint(scene: Scene, cam: Camera): Vec2 | null {
  const t = cam.target;
  if (t.kind === 'point') return t.p;
  if (t.kind === 'actor') return scene.actors.find((a) => a.id === t.id)?.transform.pos ?? null;
  if (t.kind === 'group') {
    const g = scene.groups.find((x) => x.id === t.id);
    const pts = scene.actors.filter((a) => g?.members.includes(a.id)).map((a) => a.transform.pos);
    if (pts.length === 0) return null;
    return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  }
  return null;
}

/** Facing on the plan. Derived from the target when aimed, so it follows actors instantly; stored rot otherwise. */
export function cameraRot(scene: Scene, cam: Camera): number {
  const p = aimPoint(scene, cam);
  const c = cam.transform.pos;
  return p && (p.x !== c.x || p.y !== c.y) ? Math.atan2(p.y - c.y, p.x - c.x) : cam.transform.rot;
}

/** Distance, frame width and shot size at the aim point; null when not aimed. */
export function shotInfo(scene: Scene, cam: Camera): { distance: number; frameWidth: number; size: string } | null {
  const p = aimPoint(scene, cam);
  if (!p) return null;
  const distance = Math.hypot(p.x - cam.transform.pos.x, p.y - cam.transform.pos.y);
  const frameWidth = frameSizeAt(distance, cameraFov(cam, scene).h);
  return { distance, frameWidth, size: shotSize(frameWidth) };
}

/** Plan frustum: apex at the camera, edges at ±FOV/2, reaching a bit past the subject (or `reach` metres ahead). */
export function frustum(scene: Scene, cam: Camera, reach?: number): [Vec2, Vec2, Vec2] {
  const rot = cameraRot(scene, cam);
  const half = cameraFov(cam, scene).h / 2;
  const info = shotInfo(scene, cam);
  const len = reach ?? (info ? Math.max(info.distance * 1.25, 1) : 4);
  const c = cam.transform.pos;
  const edge = (a: number): Vec2 => ({ x: c.x + (Math.cos(a) * len) / Math.cos(half), y: c.y + (Math.sin(a) * len) / Math.cos(half) });
  return [c, edge(rot - half), edge(rot + half)];
}

function mapCamera(scene: Scene, id: Id, fn: (c: Camera) => Camera): Scene {
  const i = scene.cameras.findIndex((c) => c.id === id);
  if (i < 0) return scene;
  const cameras = scene.cameras.slice();
  cameras[i] = fn(cameras[i]!);
  return { ...scene, cameras };
}

/** Put a camera at another place in the setup order (setup letters 14A, 14B… follow the order). */
export function moveCamera(scene: Scene, id: Id, toIndex: number): Scene {
  const from = scene.cameras.findIndex((c) => c.id === id);
  const to = Math.min(Math.max(toIndex, 0), scene.cameras.length - 1);
  if (from < 0 || from === to) return scene;
  const cameras = scene.cameras.slice();
  cameras.splice(to, 0, ...cameras.splice(from, 1));
  return { ...scene, cameras };
}

export function addCamera(scene: Scene, id: Id, pos: Vec2, levelId: Id, target: CameraTarget = { kind: 'none' }): Scene {
  const sensor = SENSORS[0]!;
  const cam: Camera = {
    id,
    transform: { pos, rot: 0, levelId },
    height: 1.5,
    tilt: 0,
    roll: 0,
    target,
    sensorId: sensor.id,
    sensorModeId: sensor.modes[0]!.id,
    lens: { kind: 'prime', focal: 32, squeeze: 1 },
    tStop: 2.8,
    rig: { rigId: 'sticks' },
  };
  // Store the facing too, so the file is still right if the target is later removed.
  cam.transform.rot = cameraRot(scene, cam);
  return { ...scene, cameras: [...scene.cameras, cam] };
}

export function updateCamera(scene: Scene, id: Id, patch: Partial<Omit<Camera, 'id'>>): Scene {
  return mapCamera(scene, id, (c) => ({ ...c, ...patch }));
}

/** Focal length; on a zoom it stays inside the zoom's range. */
export function setLens(scene: Scene, id: Id, focal: number): Scene {
  return mapCamera(scene, id, (c) => {
    const f = c.lens.kind === 'zoom' ? Math.min(Math.max(focal, c.lens.min), c.lens.max) : focal;
    return { ...c, lens: { ...c.lens, focal: f } };
  });
}

/**
 * Switch prime ↔ zoom, or change a zoom's range (min ≤ max, the focal is kept inside it).
 * A new zoom spans the current focal (½× to 2×) unless a range is given.
 */
export function setZoom(scene: Scene, id: Id, range: { min: number; max: number } | null): Scene {
  return mapCamera(scene, id, (c) => {
    const { focal, squeeze } = c.lens;
    if (!range) return { ...c, lens: { kind: 'prime', focal, squeeze } };
    const min = Math.max(1, Math.min(range.min, range.max));
    const max = Math.max(range.min, range.max, min);
    return { ...c, lens: { kind: 'zoom', min, max, focal: Math.min(Math.max(focal, min), max), squeeze } };
  });
}

/** Camera move types offered in the inspector (free text is kept too). */
export const MOVE_TYPES = ['static', 'push-in', 'pull-out', 'track L', 'track R', 'arc L', 'arc R', 'crane up', 'crane down', 'follow', 'handheld'];

export function setMoveType(scene: Scene, id: Id, type: string): Scene {
  return mapCamera(scene, id, (c) => {
    const { move: _m, ...rest } = c;
    return type === 'static' && !c.move?.path?.length ? rest : { ...c, move: { ...c.move, type } };
  });
}

/**
 * Length of the camera's travel (plan position through its beat keys) and, when the beats have start times,
 * the time it takes and the speed. Derived, never stored.
 */
export function moveStats(scene: Scene, cam: Camera): { length: number; seconds?: number; speed?: number } {
  const keys = cam.move?.path ?? [];
  let length = 0;
  let at = cam.transform.pos;
  keys.forEach((k, i) => {
    // The first key is reached straight from the plan position; later segments may be bent.
    length += arcLength(at, k.pos, i > 0 ? (k.bend ?? 0) : 0);
    at = k.pos;
  });
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  const t0 = beats[0]?.start;
  const t1 = beats.find((b) => b.id === keys.at(-1)?.beatId)?.start;
  if (keys.length === 0 || t0 === undefined || t1 === undefined || t1 <= t0) return { length };
  return { length, seconds: t1 - t0, speed: length / (t1 - t0) };
}

/** A project's own sensor / rig is copied into the scene (once), so the .blk works without the project. */
function carry<K extends 'sensors' | 'rigs'>(scene: Scene, key: K, def: NonNullable<Scene[K]>[number], shipped: Array<{ id: string }>): Scene {
  if (shipped.some((x) => x.id === def.id)) return scene;
  const list = (scene[key] ?? []) as Array<{ id: string }>;
  return { ...scene, [key]: [...list.filter((x) => x.id !== def.id), def] };
}

export function setCameraSensor(scene: Scene, id: Id, sensor: SensorDef, modeId: Id): Scene {
  return carry(
    mapCamera(scene, id, (c) => ({ ...c, sensorId: sensor.id, sensorModeId: modeId })),
    'sensors',
    sensor,
    SENSORS,
  );
}

export function setCameraRig(scene: Scene, id: Id, rig: RigDef): Scene {
  return carry(
    mapCamera(scene, id, (c) => ({ ...c, rig: { ...c.rig, rigId: rig.id } })),
    'rigs',
    rig,
    RIGS,
  );
}

/** R key: the next rig of the list (the project's rigs, else the shipped ones). */
export function nextRig(scene: Scene, id: Id, rigs: RigDef[] = RIGS): Scene {
  const c = scene.cameras.find((x) => x.id === id);
  if (rigs.length === 0 || !c) return scene;
  const i = rigs.findIndex((r) => r.id === c.rig.rigId);
  return setCameraRig(scene, id, rigs[(i + 1) % rigs.length]!);
}

/** Manual rotation breaks auto-aim: the camera keeps the new facing and stops following its target. */
export function setCameraRot(scene: Scene, id: Id, rot: number): Scene {
  return mapCamera(scene, id, (c) => ({ ...c, target: { kind: 'none' }, transform: { ...c.transform, rot } }));
}

/** Change what the camera aims at; keeps the stored facing in sync with the new target. */
export function aimCamera(scene: Scene, id: Id, target: CameraTarget): Scene {
  return mapCamera(scene, id, (c) => {
    const next = { ...c, target };
    return { ...next, transform: { ...c.transform, rot: cameraRot(scene, next) } };
  });
}

/** Put the camera in a coverage group (its 180° line is then checked), or take it out with `undefined`. */
export function setCameraGroup(scene: Scene, id: Id, groupId: Id | undefined): Scene {
  return mapCamera(scene, id, (c) => {
    const { groupId: _old, ...rest } = c;
    return groupId ? { ...rest, groupId } : rest;
  });
}

/** Where an attached camera stands for this pose of its actor: the offset turns with them (a body-mounted rig). */
export function attachedTransform(actor: Transform, cam: Camera & { attach: CameraAttach }): Transform {
  const { offset, rot } = cam.attach;
  const [c, s] = [Math.cos(actor.rot), Math.sin(actor.rot)];
  return { ...cam.transform, levelId: actor.levelId, pos: { x: actor.pos.x + offset.x * c - offset.y * s, y: actor.pos.y + offset.x * s + offset.y * c }, rot: actor.rot + rot };
}

/** The attachment that keeps a camera standing at `cam` while its actor stands at `actor`. */
export function attachFor(actorId: Id, actor: Transform, cam: Transform): CameraAttach {
  const [dx, dy] = [cam.pos.x - actor.pos.x, cam.pos.y - actor.pos.y];
  const [c, s] = [Math.cos(actor.rot), Math.sin(actor.rot)];
  return { actorId, offset: { x: dx * c + dy * s, y: -dx * s + dy * c }, rot: cam.rot - actor.rot };
}

/** Attached cameras placed where their actor (as placed) puts them; the store runs this on every edit. A missing actor leaves the camera where it is. */
export function syncAttached(scene: Scene): Scene {
  let changed = false;
  const cameras = scene.cameras.map((c) => {
    const actor = c.attach && scene.actors.find((a) => a.id === c.attach!.actorId);
    if (!actor) return c;
    const t = attachedTransform(actor.transform, c as Camera & { attach: CameraAttach });
    const old = c.transform;
    if (Math.abs(t.pos.x - old.pos.x) < 1e-9 && Math.abs(t.pos.y - old.pos.y) < 1e-9 && Math.abs(t.rot - old.rot) < 1e-9 && t.levelId === old.levelId) return c;
    changed = true;
    return { ...c, transform: t };
  });
  return changed ? { ...scene, cameras } : scene;
}

/** Store the attachment (or drop it with `null`) without moving the camera. */
export function setCameraAttach(scene: Scene, id: Id, attach: CameraAttach | null): Scene {
  return mapCamera(scene, id, (c) => {
    const { attach: _a, ...rest } = c;
    return attach ? { ...rest, attach } : rest;
  });
}
