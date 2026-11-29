import { describe, expect, it } from 'vitest';
import { applyCoverage, axisFlips, groupActive, groupAxis, presetMembers, quickCamera, updateGroup, wrongSideCameras } from './groups';
import { proposeCoverage, tableSides, type PresetActor } from './coverage';
import { addActor, setPathKey } from './actors';
import { deleteObject, setTransform } from './scene';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;
const g1 = scene.groups[0]!;

describe('groups and the 180° line', () => {
  it('is active in its beats, or always when it lists none', () => {
    expect(groupActive(g1, 'b1')).toBe(false);
    expect(groupActive(g1, 'b3')).toBe(true);
    expect(groupActive({ ...g1, beatIds: [] }, 'b1')).toBe(true);
  });

  it('takes the axis from the actors', () => {
    expect(groupAxis(scene, g1)).toEqual([{ x: 3.1, y: 3 }, { x: 4.9, y: 3 }]);
    expect(groupAxis(scene, { ...g1, axis: undefined })).toBeNull();
  });

  it('flags a camera that crosses the line, only while the group is active', () => {
    expect(wrongSideCameras(scene, 'b3').size).toBe(0);
    const crossed = setTransform(scene, 'cB', { pos: { x: 5.8, y: 1 } }); // above the Mara–Jonas line
    expect([...wrongSideCameras(crossed, 'b3')]).toEqual(['cB']);
    expect(wrongSideCameras(crossed, 'b1').size).toBe(0); // group not active in beat 1
  });

  it('keeps the axis only between members', () => {
    const s = updateGroup(scene, 'g1', { members: ['mara'] });
    expect(s.groups[0]!.axis).toBeUndefined();
    expect(updateGroup(scene, 'g1', { name: 'X' }).groups[0]!.axis).toEqual(['mara', 'jonas']);
  });

  it('delete releases the cameras', () => {
    const s = deleteObject(scene, 'g1');
    expect(s.groups).toEqual([]);
    expect(s.cameras.every((c) => c.groupId === undefined)).toBe(true);
    expect(s.cameras.find((c) => c.id === 'cA')!.target).toEqual({ kind: 'none' });
  });
});

describe('presets', () => {
  const four = ['a1', 'a2'].reduce((s, id, i) => addActor(s, id, { x: 3.1 + i * 1.8, y: 4 }, 'l0'), scene);

  it('picks the nearest actors for each preset, or null when short', () => {
    expect(presetMembers(scene, 'mara', 'dialogue')).toEqual(['mara', 'jonas']);
    expect(presetMembers(scene, 'mara', 'triangle')).toBeNull();
    expect(presetMembers(four, 'mara', 'table')).toHaveLength(4);
    expect(presetMembers(four, 'mara', 'circle')).toHaveLength(4);
  });

  it('dialogue reuses the existing pair group and keeps all cameras on one side', () => {
    const bare = { ...scene, cameras: [] };
    const s = applyCoverage(bare, 'dialogue', ['mara', 'jonas']);
    expect(s.groups).toHaveLength(1);
    const added = s.cameras;
    expect(added.map((c) => c.note)).toEqual(['Master', 'OTS on MARA', 'OTS on JONAS', 'Single on MARA', 'Single on JONAS']);
    expect(added.every((c) => c.groupId === 'g1')).toBe(true);
    expect(added[0]!.target).toEqual({ kind: 'group', id: 'g1' });
    expect(wrongSideCameras(s, 'b3').size).toBe(0);
  });

  it('does not add a setup the group already has', () => {
    // SC14 has Master + both OTS: only the two clean singles are added, and a second press adds nothing.
    const once = applyCoverage(scene, 'dialogue', ['mara', 'jonas']);
    expect(once.cameras.map((c) => c.note).slice(3)).toEqual(['Single on MARA', 'Single on JONAS']);
    expect(applyCoverage(once, 'dialogue', ['mara', 'jonas'])).toBe(once);
    const noMaster = { ...scene, cameras: scene.cameras.filter((c) => c.note !== 'Master') };
    expect(applyCoverage(noMaster, 'dialogue', ['mara', 'jonas']).cameras.map((c) => c.note)).toEqual(['OTS on MARA', 'OTS on JONAS', 'Master', 'Single on MARA', 'Single on JONAS']);
  });

  it('keeps preset cameras inside the walls', () => {
    // Actors near the bottom wall (y = 6): the master would land outside at y ≈ 7.5.
    const low = setTransform(setTransform(scene, 'mara', { pos: { x: 3.1, y: 5 } }), 'jonas', { pos: { x: 4.9, y: 5 } });
    const added = applyCoverage({ ...low, cameras: [] }, 'dialogue', ['mara', 'jonas']).cameras;
    expect(added).toHaveLength(5);
    expect(added.every((c) => c.transform.pos.y <= 6 - 0.3 + 1e-9 && c.transform.pos.y > 0)).toBe(true);
  });

  it('a new pair gets its own group with an axis; 3+ get none', () => {
    const s = applyCoverage(four, 'dialogue', ['a1', 'a2']);
    expect(s.groups.at(-1)).toMatchObject({ members: ['a1', 'a2'], axis: ['a1', 'a2'], beatIds: [] });
    const t = applyCoverage(four, 'triangle', ['mara', 'jonas', 'a1']);
    expect(t.groups.at(-1)!.axis).toBeUndefined();
    expect(t.cameras.length - four.cameras.length).toBe(7); // master + OTS and clean single on each of 3
  });

  it('table splits the two sides and adds master, two 2-shots, and an OTS and a clean single on each', () => {
    const actors: PresetActor[] = [
      { id: 'p', name: 'P', pos: { x: 0, y: 0 }, rot: 0 },
      { id: 'q', name: 'Q', pos: { x: 3, y: 1 }, rot: 0 },
      { id: 'r', name: 'R', pos: { x: 1, y: 0 }, rot: 0 },
      { id: 's', name: 'S', pos: { x: 2, y: 1 }, rot: 0 },
    ];
    const [a, b] = tableSides(actors);
    expect(a.map((x) => x.id).sort()).toEqual(['p', 'r']);
    expect(b.map((x) => x.id).sort()).toEqual(['q', 's']);
    expect(proposeCoverage('table', actors)).toHaveLength(11);
  });

  it('master stands on the side the group opens to; a closed circle keeps the viewer side', () => {
    const up = -Math.PI / 2; // facing -y (up the plan)
    const open: PresetActor[] = [
      { id: 'p', name: 'P', pos: { x: 0, y: 0 }, rot: up + 0.4 },
      { id: 'q', name: 'Q', pos: { x: 2, y: 0 }, rot: up - 0.4 },
      { id: 'r', name: 'R', pos: { x: 1, y: 1 }, rot: up },
    ];
    expect(proposeCoverage('triangle', open)[0]!.pos.y).toBeLessThan(0);
    const c = { x: 1, y: 1 / 3 };
    const closed = open.map((a) => ({ ...a, rot: Math.atan2(c.y - a.pos.y, c.x - a.pos.x) }));
    expect(proposeCoverage('triangle', closed)[0]!.pos.y).toBeGreaterThan(1);
  });

  it('each actor gets an OTS over the one they face and a clean single past them, outside the pair', () => {
    // P faces R (not the nearer Q): its OTS stands behind R, its single short of R and off the P–R line.
    const actors: PresetActor[] = [
      { id: 'p', name: 'P', pos: { x: 0, y: 0 }, rot: Math.atan2(2, 1) },
      { id: 'q', name: 'Q', pos: { x: 1.5, y: 0 }, rot: Math.PI },
      { id: 'r', name: 'R', pos: { x: 1, y: 2 }, rot: -Math.PI / 2 },
    ];
    const cams = proposeCoverage('triangle', actors);
    expect(cams.map((c) => c.note)).toEqual(['Master', 'OTS on P', 'Single on P', 'OTS on Q', 'Single on Q', 'OTS on R', 'Single on R']);
    const [, ots, single] = cams;
    const d = (v: { x: number; y: number }) => Math.hypot(v.x, v.y);
    expect(d(ots!.pos)).toBeGreaterThan(d(actors[2]!.pos)); // behind R
    expect(d(single!.pos)).toBeLessThan(d(actors[2]!.pos)); // short of R: R out of frame
    expect([ots!.focal, single!.focal]).toEqual([50, 75]);
    // Both on the outer side of the P–R line (away from Q, the rest of the group).
    const side = (v: { x: number; y: number }) => Math.sign(1 * v.y - 2 * v.x);
    expect(side(ots!.pos)).toBe(side(single!.pos));
    expect(side(ots!.pos)).toBe(-side(actors[1]!.pos));
  });

  it('walk-and-talk leads in front of where they face', () => {
    const actors: PresetActor[] = [
      { id: 'p', name: 'P', pos: { x: 0, y: 0 }, rot: 0 },
      { id: 'q', name: 'Q', pos: { x: 0, y: 1 }, rot: 0 },
    ];
    const [lead, side] = proposeCoverage('walkAndTalk', actors);
    expect(lead!.pos.x).toBeGreaterThan(2);
    expect(side!.pos.y).toBeGreaterThan(3); // beside the walk, on the viewer side (+y)
    expect(lead!.rigId).toBe('steadicam');
  });
});

describe('axis across beats', () => {
  it('is quiet while the pair keeps its line', () => {
    expect(axisFlips(scene, 'g1')).toEqual([]);
  });

  it('flags cameras that end up across the line when an actor walks round', () => {
    // B3: JONAS walks to below MARA, so the line turns 90° and the cameras right of MARA change side.
    const s = setPathKey(scene, 'jonas', 'b3', { x: 3.1, y: 4.5 });
    expect(axisFlips(s, 'g1')).toEqual([{ from: 'b2', to: 'b3', cameraIds: ['cA', 'cB'] }]);
  });
});

describe('quick camera on an actor', () => {
  const cam = (s: Scene) => s.cameras.at(-1)!;
  it('master aims at the pair, on the side of the cameras already there', () => {
    const c = cam(quickCamera(scene, 'c9', 'mara', 'master'));
    expect(c).toMatchObject({ id: 'c9', target: { kind: 'group', id: 'g1' }, lens: { focal: 24 } });
    expect(c.transform.pos.y).toBeGreaterThan(3);
    expect(c.transform.pos.y).toBeLessThan(6); // pulled back inside the room
  });

  it('OTS stands behind the partner, single close in front of the actor', () => {
    const ots = cam(quickCamera(scene, 'c9', 'mara', 'ots'));
    expect(ots.target).toEqual({ kind: 'actor', id: 'mara' });
    expect(ots.transform.pos.x).toBeGreaterThan(4.9);
    const single = cam(quickCamera(scene, 'c9', 'mara', 'single'));
    expect(Math.hypot(single.transform.pos.x - 3.1, single.transform.pos.y - 3)).toBeCloseTo(1.8);
    expect(single.lens.focal).toBe(75);
  });

  it('without a partner: master in front of the actor, no OTS', () => {
    const alone = deleteObject(scene, 'jonas');
    expect(cam(quickCamera(alone, 'c9', 'mara', 'master')).transform.pos).toEqual({ x: 7.1, y: 3 });
    expect(quickCamera(alone, 'c9', 'mara', 'ots')).toBe(alone);
  });
});
