import { describe, expect, it } from 'vitest';
import { addActor, addCrowd, addExtra, crowdCount, polygonArea, partnerOf, removePathKey, setPathBend, setPathKey, setStandIn, updateActor, updateExtra } from './actors';
import { deleteObject, findTransform, newId, setTransform } from './scene';
import { facePartnerInBeat } from './playback';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;

describe('actors', () => {
  it('removing a key straightens the segment that now joins its neighbours', () => {
    let s = setPathKey(setPathKey(setPathKey(scene, 'mara', 'b1', { x: 1, y: 1 }), 'mara', 'b2', { x: 3, y: 1 }), 'mara', 'b3', { x: 5, y: 1 });
    s = setPathBend(setPathBend(s, 'mara', 'b2', 0.5), 'mara', 'b3', 1);
    const path = (x: Scene) => x.actors.find((a) => a.id === 'mara')!.path!;
    expect(path(removePathKey(s, 'mara', 'b2')).map((k) => k.bend)).toEqual([undefined, undefined]);
    expect(path(removePathKey(s, 'mara', 'b3')).map((k) => k.bend)).toEqual([undefined, 0.5]); // the last key: nothing after it changes
  });

  it('setPathBend sets and clears the bend of the segment arriving at a key', () => {
    let s = setPathKey(setPathKey(scene, 'mara', 'b1', { x: 1, y: 1 }), 'mara', 'b2', { x: 5, y: 1 });
    const key = (x: Scene) => x.actors.find((a) => a.id === 'mara')!.path!.find((k) => k.beatId === 'b2')!;
    s = setPathBend(s, 'mara', 'b2', 1.2);
    expect(key(s).bend).toBe(1.2);
    expect(key(setPathKey(s, 'mara', 'b2', { x: 6, y: 1 })).bend).toBe(1.2); // moving the key keeps the bulge
    expect('bend' in key(setPathBend(s, 'mara', 'b2', 0))).toBe(false); // straight = no field in the file
    expect(setPathBend(s, 'nobody', 'b2', 1)).toBe(s);
  });

  it('adds actors and extras with fresh ids', () => {
    const id = newId(scene, 'a');
    expect(id).toBe('a1');
    const s = addExtra(addActor(scene, id, { x: 1, y: 1 }, 'l0'), newId(scene, 'x'), { x: 2, y: 2 }, 'l0');
    expect(s.actors.at(-1)).toMatchObject({ id: 'a1', name: 'ACTOR 3', role: 'principal' });
    expect(s.extras[0]).toMatchObject({ id: 'x1', kind: 'single', levelId: 'l0' });
    expect(newId(s, 'a')).toBe('a2');
  });

  it('renames and sets eye height', () => {
    const s = updateActor(scene, 'mara', { name: 'MARA K.', eyeHeight: 1.55 });
    expect(s.actors[0]).toMatchObject({ name: 'MARA K.', eyeHeight: 1.55 });
    expect(updateActor(scene, 'nope', { name: 'x' })).toBe(scene);
  });

  it('keeps path keys one per beat, in beat order', () => {
    let s = setPathKey(scene, 'mara', 'b4', { x: 5, y: 5 });
    s = setPathKey(s, 'mara', 'b3', { x: 4, y: 4 });
    s = setPathKey(s, 'mara', 'b1', { x: 1, y: 1 }); // replaces the existing b1 key
    expect(s.actors[0]!.path!.map((k) => k.beatId)).toEqual(['b1', 'b2', 'b3', 'b4']);
    expect(s.actors[0]!.path![0]!.pos).toEqual({ x: 1, y: 1 });
  });

  it('drops the path field when the last key is removed', () => {
    let s = setPathKey(scene, 'jonas', 'b2', { x: 1, y: 1 });
    s = removePathKey(s, 'jonas', 'b2');
    expect('path' in s.actors[1]!).toBe(false);
  });

  it('faces the axis partner', () => {
    const moved = setTransform(scene, 'mara', { pos: { x: 4.9, y: 1 } }); // straight above Jonas
    expect(findTransform(facePartnerInBeat(moved, 'mara', null), 'mara')?.rot).toBeCloseTo(Math.PI / 2);
    expect(findTransform(facePartnerInBeat(scene, 'jonas', null), 'jonas')?.rot).toBeCloseTo(Math.PI);
  });

  it('faces the nearest actor when there is no axis, and nobody when alone', () => {
    let s = addActor({ ...scene, groups: [] }, 'a1', { x: 3.1, y: 5 }, 'l0');
    expect(findTransform(facePartnerInBeat(s, 'a1', null), 'a1')?.rot).toBeCloseTo(-Math.PI / 2); // Mara is above
    s = { ...scene, actors: scene.actors.slice(0, 1), groups: [] };
    expect(facePartnerInBeat(s, 'mara', null)).toBe(s);
  });
});

describe('delete', () => {
  it('removes an actor and every reference to it', () => {
    const s = deleteObject(scene, 'jonas');
    expect(s.actors.map((a) => a.id)).toEqual(['mara']);
    expect(s.groups[0]!.members).toEqual(['mara']);
    expect(s.groups[0]!.axis).toBeUndefined();
    expect(s.cameras.find((c) => c.id === 'cC')!.target).toEqual({ kind: 'none' });
    const mug = s.props.find((p) => p.id === 'p1')!;
    expect(mug.attachedTo).toBeUndefined();
    expect(mug.transform?.pos).toEqual({ x: 4.9, y: 3 });
  });

  it('turns a stand-in for a deleted actor back into a principal', () => {
    const withStandIn = { ...scene, actors: scene.actors.map((a) => (a.id === 'mara' ? { ...a, role: 'standIn' as const, standInFor: 'jonas' } : a)) };
    const mara = deleteObject(withStandIn, 'jonas').actors[0]!;
    expect(mara.role).toBe('principal');
    expect(mara).not.toHaveProperty('standInFor');
  });

  it('removes a wall together with its openings, and other objects alone', () => {
    expect(deleteObject(scene, 'w1').environment.map((e) => e.id)).toEqual(['t1']);
    expect(deleteObject(scene, 'cB').cameras.map((c) => c.id)).toEqual(['cA', 'cC']);
    expect(deleteObject(scene, 'nope')).toBe(scene);
  });

  it('sets and clears a stand-in', () => {
    const s = setStandIn(scene, 'jonas', 'mara');
    expect(s.actors.find((a) => a.id === 'jonas')).toMatchObject({ role: 'standIn', standInFor: 'mara' });
    expect(setStandIn(s, 'mara', 'jonas')).toBe(s); // jonas is not a principal
    expect(setStandIn(scene, 'mara', 'mara')).toBe(scene);
    const back = setStandIn(s, 'jonas', null).actors.find((a) => a.id === 'jonas')!;
    expect(back.role).toBe('principal');
    expect(back).not.toHaveProperty('standInFor');
  });

  it('deleting the aimed-at actor keeps the camera facing where it looked', () => {
    const moved = setTransform(scene, 'mara', { pos: { x: 5.8, y: 1 } }); // cB stored rot is now stale
    const cam = deleteObject(moved, 'mara').cameras.find((c) => c.id === 'cB')!;
    expect(cam.target).toEqual({ kind: 'none' });
    expect(cam.transform.rot).toBeCloseTo(-Math.PI / 2); // straight up the plan toward MARA's last position
  });

  it('edits an extra', () => {
    const s = updateExtra(addExtra(scene, 'x1', { x: 1, y: 1 }, 'l0'), 'x1', { label: 'Waiter', behavior: 'walking' });
    expect(s.extras[0]).toMatchObject({ label: 'Waiter', behavior: 'walking' });
  });

  it('extras walk paths too, and play back', async () => {
    const { poseAt } = await import('./playback');
    let s = addExtra(scene, 'x1', { x: 1, y: 1 }, 'l0');
    s = setPathKey(setPathKey(s, 'x1', 'b2', { x: 2, y: 1 }), 'x1', 'b1', { x: 1, y: 1 });
    expect(s.extras[0]!.path!.map((k) => k.beatId)).toEqual(['b1', 'b2']);
    expect(poseAt(s, 1).extras[0]!.transform!.pos).toEqual({ x: 2, y: 1 });
    expect(removePathKey(removePathKey(s, 'x1', 'b1'), 'x1', 'b2').extras[0]).not.toHaveProperty('path');
  });
});

describe('crowd areas', () => {
  const square = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }];
  it('counts heads from area × density; outline edits like a zone', async () => {
    const { insertShapePoint, removeShapePoint, setShapePoint, translateShape } = await import('./walls');
    let s = addCrowd(scene, 'x9', 'l0', square);
    const crowd = () => s.extras.find((x) => x.id === 'x9')!;
    expect(polygonArea(square)).toBe(12);
    expect(crowdCount(crowd())).toBe(6); // 0.5 per m²
    s = updateExtra(s, 'x9', { density: 2, flow: Math.PI / 2, startBeatId: 'b2' });
    expect(crowdCount(crowd())).toBe(24);
    s = translateShape(s, 'x9', { x: 1, y: 0 });
    expect(crowd().area![0]).toEqual({ x: 1, y: 0 });
    s = insertShapePoint(s, 'x9', 0, { x: 3, y: -1 });
    expect(crowd().area).toHaveLength(5);
    s = setShapePoint(s, 'x9', 1, { x: 3, y: 0 });
    s = removeShapePoint(s, 'x9', 1);
    expect(crowd().area).toHaveLength(4);
    expect(removeShapePoint(removeShapePoint(s, 'x9', 0), 'x9', 0).extras.find((x) => x.id === 'x9')!.area).toHaveLength(3); // never under 3
  });
});

describe('partner', () => {
  it('is the axis mate, else nobody when alone', () => {
    expect(partnerOf(scene, 'mara')?.id).toBe('jonas');
    expect(partnerOf(deleteObject(scene, 'jonas'), 'mara')).toBeUndefined();
  });
});
