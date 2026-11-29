import type { CameraTarget, CoverageGroup, Id, Scene, Vec2 } from './types';
import { crossingCameras, sideOfAxis } from './axis';
import { poseAt, poseAtBeat, setTransformInBeat } from './playback';
import { SINGLE_DIST, dialogueCoverage, proposeCoverage, type PresetKind } from './coverage';
import { addCamera, updateCamera } from './camera';
import { newId } from './scene';
import { clearSpot } from './sight';
import { partnerOf } from './actors';

export const PRESETS: ReadonlyArray<{ kind: PresetKind; label: string; min: number; max: number }> = [
  { kind: 'dialogue', label: 'Dialogue', min: 2, max: 2 },
  { kind: 'triangle', label: 'Triangle', min: 3, max: 3 },
  { kind: 'table', label: 'Table 2v2', min: 4, max: 4 },
  { kind: 'circle', label: 'Circle', min: 3, max: 6 },
  { kind: 'walkAndTalk', label: 'Walk-and-talk', min: 2, max: 2 },
];

/** Circle preset gathers everyone this close to the anchor actor. */
const CIRCLE_RADIUS = 5;

/** A group with no beats listed is active in every beat. */
export function groupActive(g: CoverageGroup, beatId: Id | null): boolean {
  return g.beatIds.length === 0 || beatId === null || g.beatIds.includes(beatId);
}

/** The two ends of a pair's 180° line, or null for groups without an axis (3+ use a circle). */
export function groupAxis(scene: Scene, g: CoverageGroup): [Vec2, Vec2] | null {
  if (!g.axis) return null;
  const a = scene.actors.find((x) => x.id === g.axis![0])?.transform.pos;
  const b = scene.actors.find((x) => x.id === g.axis![1])?.transform.pos;
  return a && b ? [a, b] : null;
}

/** Cameras standing on the wrong side of their group's 180° line, for groups active in this beat. */
export function wrongSideCameras(scene: Scene, beatId: Id | null): Set<Id> {
  const out = new Set<Id>();
  for (const g of scene.groups) {
    const axis = groupAxis(scene, g);
    if (!axis || !groupActive(g, beatId)) continue;
    const cams = scene.cameras.filter((c) => c.groupId === g.id);
    for (const i of crossingCameras(axis[0], axis[1], cams.map((c) => c.transform.pos))) out.add(cams[i]!.id);
  }
  return out;
}

/**
 * The line crossed between consecutive beats: actors walk so that a group camera ends up on the other side
 * of the pair's axis from one beat to the next (cutting B → B+1 on that camera jumps the line).
 * Only beats where the group is active count; cameras stay where they are on the plan.
 */
export function axisFlips(scene: Scene, groupId: Id): Array<{ from: Id; to: Id; cameraIds: Id[] }> {
  const g = scene.groups.find((x) => x.id === groupId);
  if (!g?.axis) return [];
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  const cams = scene.cameras.filter((c) => c.groupId === g.id);
  const sides = beats.map((_, i) => {
    const axis = groupAxis(poseAt(scene, i), g);
    return axis ? cams.map((c) => sideOfAxis(axis[0], axis[1], c.transform.pos)) : null;
  });
  const out: Array<{ from: Id; to: Id; cameraIds: Id[] }> = [];
  for (let i = 0; i + 1 < beats.length; i++) {
    const [a, b] = [sides[i], sides[i + 1]];
    if (!a || !b || !groupActive(g, beats[i]!.id) || !groupActive(g, beats[i + 1]!.id)) continue;
    const cameraIds = cams.filter((_, k) => a[k] !== b[k]).map((c) => c.id);
    if (cameraIds.length) out.push({ from: beats[i]!.id, to: beats[i + 1]!.id, cameraIds });
  }
  return out;
}

export function updateGroup(scene: Scene, id: Id, patch: Partial<Omit<CoverageGroup, 'id'>>): Scene {
  const i = scene.groups.findIndex((g) => g.id === id);
  if (i < 0) return scene;
  const groups = scene.groups.slice();
  const { axis, ...rest } = { ...groups[i]!, ...patch };
  // An axis must join two current members; otherwise the group falls back to a circle.
  groups[i] = axis && rest.members.includes(axis[0]) && rest.members.includes(axis[1]) && axis[0] !== axis[1] ? { ...rest, axis } : rest;
  return { ...scene, groups };
}

/**
 * Members for a preset around the anchor actor: the anchor plus the nearest principal actors on its level.
 * Null when there are not enough actors for this preset.
 */
export function presetMembers(scene: Scene, anchorId: Id, kind: PresetKind): Id[] | null {
  const preset = PRESETS.find((p) => p.kind === kind)!;
  const anchor = scene.actors.find((a) => a.id === anchorId);
  if (!anchor) return null;
  const p = anchor.transform.pos;
  const d = (x: Vec2) => Math.hypot(x.x - p.x, x.y - p.y);
  const others = scene.actors
    .filter((a) => a.id !== anchorId && a.role === 'principal' && a.transform.levelId === anchor.transform.levelId)
    .sort((a, b) => d(a.transform.pos) - d(b.transform.pos));
  const pool = kind === 'circle' ? others.filter((a) => d(a.transform.pos) <= CIRCLE_RADIUS) : others;
  const n = Math.min(preset.max, pool.length + 1);
  return n >= preset.min ? [anchorId, ...pool.slice(0, n - 1).map((a) => a.id)] : null;
}

/**
 * Apply a coverage preset: reuse the group with exactly these members (or create one, with a 180° axis
 * for pairs), then add the proposed cameras it doesn't have yet. Everything lands in one scene = one undo step.
 * Same scene when the group already has every setup of the preset.
 */
export function applyCoverage(scene: Scene, kind: PresetKind, memberIds: Id[], beatId: Id | null = null): Scene {
  // Cameras go around where the actors stand in the picked beat.
  const posed = poseAtBeat(scene, beatId);
  const actors = memberIds.flatMap((id) => {
    const a = posed.actors.find((x) => x.id === id);
    return a ? [{ id, name: a.name, pos: a.transform.pos, rot: a.transform.rot }] : [];
  });
  if (actors.length < 2) return scene;
  const same = (g: CoverageGroup) => g.members.length === memberIds.length && memberIds.every((m) => g.members.includes(m));
  let s = scene;
  let group = s.groups.find(same);
  if (!group) {
    group = {
      id: newId(s, 'g'),
      name: actors.map((a) => a.name).join(' + '),
      members: memberIds,
      beatIds: [],
      ...(memberIds.length === 2 ? { axis: [memberIds[0]!, memberIds[1]!] as [Id, Id] } : {}),
    };
    s = { ...s, groups: [...s.groups, group] };
  }
  const gid = group.id;
  const levelId = scene.actors.find((a) => a.id === memberIds[0])!.transform.levelId;
  const existing = s.cameras.filter((c) => c.groupId === gid).map((c) => c.transform.pos);
  const centre = { x: actors.reduce((t, a) => t + a.pos.x, 0) / actors.length, y: actors.reduce((t, a) => t + a.pos.y, 0) / actors.length };
  // A setup the group already has (same note: "Master", "OTS on MARA"…) is not added twice.
  const have = new Set(s.cameras.filter((c) => c.groupId === gid).map((c) => c.note));
  const fresh = proposeCoverage(kind, actors, existing).filter((p) => !have.has(p.note));
  if (fresh.length === 0) return scene;
  for (const p of fresh) {
    const id = newId(s, 'c');
    const target: CameraTarget = p.target.kind === 'group' ? { kind: 'group', id: gid } : p.target;
    // Inside the walls and off the furniture: pulled back toward what it looks at.
    const t = p.target;
    const subject = t.kind === 'actor' ? (actors.find((a) => a.id === t.id)?.pos ?? centre) : centre;
    const spot = clearSpot(s, levelId, subject, p.pos);
    s = addCamera(s, id, spot, levelId, target);
    s = updateCamera(s, id, {
      lens: { kind: 'prime', focal: p.focal, squeeze: 1 },
      rig: { rigId: p.rigId },
      note: p.note,
      groupId: gid,
      ...(p.height !== undefined ? { height: p.height } : {}),
      ...(p.follow ? { move: { type: 'follow' } } : {}),
    });
    // A follow camera dropped in a later beat: its placed (first-beat) position is worked out from there.
    if (p.follow) s = setTransformInBeat(s, id, { pos: spot }, beatId);
  }
  return s;
}

export type QuickShot = 'master' | 'ots' | 'single';

/** Distance of a partner-less master from the actor, metres (a single: SINGLE_DIST). */
const MASTER_DIST = 4;
const QUICK_LOOK: Record<QuickShot, { focal: number; rigId: string; note: string }> = {
  master: { focal: 24, rigId: 'sticks', note: 'Master ·' },
  ots: { focal: 50, rigId: 'easyrig', note: 'OTS on' },
  single: { focal: 75, rigId: 'sticks', note: 'Single on' },
};

/**
 * One camera on an actor (right-click menu): master of them and their partner, over-the-shoulder onto them,
 * or a single. Placed like the dialogue preset (same side of the axis as the cameras already there).
 * Without a partner: master / single straight in front of the actor; OTS needs a partner (same scene).
 */
export function quickCamera(scene: Scene, id: Id, actorId: Id, shot: QuickShot): Scene {
  const a = scene.actors.find((x) => x.id === actorId);
  if (!a) return scene;
  const levelId = a.transform.levelId;
  const p = a.transform.pos;
  const b = partnerOf(scene, actorId);
  let pos: Vec2;
  let target: CameraTarget = { kind: 'actor', id: actorId };
  let subject = p;
  if (b) {
    const q = b.transform.pos;
    const existing = scene.cameras.filter((c) => c.transform.levelId === levelId).map((c) => c.transform.pos);
    const [master, ots, , single] = dialogueCoverage(p, q, existing, undefined, [a.name, b.name]);
    if (shot === 'master') {
      const pair = scene.groups.find((g) => g.members.length === 2 && g.members.includes(actorId) && g.members.includes(b.id));
      subject = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      target = pair ? { kind: 'group', id: pair.id } : { kind: 'point', p: subject };
      pos = master!.pos;
    } else if (shot === 'ots') pos = ots!.pos;
    else pos = single!.pos; // toward the partner, off the axis on the OTS side: partner out of frame
  } else {
    if (shot === 'ots') return scene;
    const r = a.transform.rot;
    const d = shot === 'master' ? MASTER_DIST : SINGLE_DIST;
    pos = { x: p.x + Math.cos(r) * d, y: p.y + Math.sin(r) * d };
  }
  const s = addCamera(scene, id, clearSpot(scene, levelId, subject, pos), levelId, target);
  const look = QUICK_LOOK[shot];
  return updateCamera(s, id, { lens: { kind: 'prime', focal: look.focal, squeeze: 1 }, rig: { rigId: look.rigId }, note: `${look.note} ${a.name}` });
}

