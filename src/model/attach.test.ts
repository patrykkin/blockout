import { describe, expect, it } from 'vitest';
import { attachCamera, detachCamera, moveManyInBeat, poseAtBeat, setTransformInBeat, turnCameraInBeat } from './playback';
import { attachedTransform, attachFor, syncAttached } from './camera';
import { deleteObject, duplicateAt } from './scene';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;
const cam = (s: Scene, id = 'cA') => s.cameras.find((c) => c.id === id)!;
const pos = (s: Scene, id = 'cA') => cam(s, id).transform.pos;

describe('camera attached to an actor', () => {
  it('attachFor and attachedTransform are inverse, turning with the actor', () => {
    const actor = { pos: { x: 1, y: 2 }, rot: 0.7, levelId: 'l0' };
    const at = { pos: { x: 3, y: 1 }, rot: 2, levelId: 'l0' };
    const a = attachFor('mara', actor, at);
    const back = attachedTransform(actor, { ...cam(scene), attach: a });
    expect(back.pos.x).toBeCloseTo(3, 9);
    expect(back.pos.y).toBeCloseTo(1, 9);
    expect(back.rot).toBeCloseTo(2, 9);
    // The actor turns 90°: the camera circles round them by 90°.
    const turned = attachedTransform({ ...actor, rot: actor.rot + Math.PI / 2 }, { ...cam(scene), attach: a });
    expect(turned.pos.x).toBeCloseTo(1 + 1, 9); // offset (2, -1) turned 90° → (1, 2)
    expect(turned.pos.y).toBeCloseTo(2 + 2, 9);
    expect(turned.rot).toBeCloseTo(2 + Math.PI / 2, 9);
  });

  it('stays where it is when attached, then rides with the actor dragged as placed', () => {
    const s = attachCamera(scene, 'cA', 'mara', null);
    expect(pos(s)).toEqual(pos(scene));
    expect(cam(s).attach?.actorId).toBe('mara');
    const moved = syncAttached(setTransformInBeat(s, 'mara', { pos: { x: 4.1, y: 3.5 } }, null));
    expect(pos(moved).x).toBeCloseTo(pos(scene).x + 1, 9);
    expect(pos(moved).y).toBeCloseTo(pos(scene).y + 0.5, 9);
  });

  it('rides along the actor path in every beat and keeps the place it had in the beat it was attached in', () => {
    const s = attachCamera(scene, 'cA', 'mara', 'b1'); // mara at (0.9, 0.6) in B1, (3.1, 3) from B2
    expect(poseAtBeat(s, 'b1').cameras.find((c) => c.id === 'cA')!.transform.pos).toEqual(pos(scene));
    const b2 = poseAtBeat(s, 'b2').cameras.find((c) => c.id === 'cA')!.transform.pos;
    expect(b2.x).toBeCloseTo(pos(scene).x + 2.2, 9);
    expect(b2.y).toBeCloseTo(pos(scene).y + 2.4, 9);
  });

  it('dragged or turned by hand it stays attached at its new place', () => {
    const s = attachCamera(scene, 'cA', 'mara', null);
    const dragged = setTransformInBeat(s, 'cA', { pos: { x: 6, y: 6 } }, null);
    expect(pos(dragged)).toEqual({ x: 6, y: 6 });
    expect(cam(dragged).attach?.actorId).toBe('mara');
    const turned = turnCameraInBeat(dragged, 'cA', 1, null);
    expect(cam(turned).transform.rot).toBeCloseTo(1, 9);
    expect(cam(turned).target.kind).toBe('none');
    const follows = syncAttached(setTransformInBeat(turned, 'mara', { pos: { x: 4.1, y: 3 } }, null));
    expect(pos(follows).x).toBeCloseTo(7, 9);
  });

  it('a multi-drag with the actor moves the camera once; without the actor it re-places it', () => {
    const s = attachCamera(scene, 'cA', 'mara', null);
    const both = moveManyInBeat(s, ['mara', 'cA'], { x: 1, y: 0 }, null);
    expect(pos(both).x).toBeCloseTo(pos(scene).x + 1, 9);
    const alone = moveManyInBeat(s, ['cA'], { x: 1, y: 0 }, null);
    expect(pos(alone).x).toBeCloseTo(pos(scene).x + 1, 9);
    const thenActor = syncAttached(setTransformInBeat(alone, 'mara', { pos: { x: 4.1, y: 3 } }, null));
    expect(pos(thenActor).x).toBeCloseTo(pos(scene).x + 2, 9);
  });

  it('detach leaves it where it stands in the picked beat, in every beat', () => {
    const s = attachCamera(scene, 'cA', 'mara', 'b1');
    const shown = poseAtBeat(s, 'b2').cameras.find((c) => c.id === 'cA')!.transform.pos;
    const d = detachCamera(s, 'cA', 'b2');
    expect(cam(d).attach).toBeUndefined();
    expect(poseAtBeat(d, 'b1').cameras.find((c) => c.id === 'cA')!.transform.pos).toEqual(shown);
  });

  it('deleting the actor frees the camera where it stands; a duplicate is free', () => {
    const s = attachCamera(scene, 'cA', 'mara', null);
    const gone = deleteObject(s, 'mara');
    expect(cam(gone).attach).toBeUndefined();
    expect(pos(gone)).toEqual(pos(scene));
    const dup = duplicateAt(s, 'cA', 'cZ', { x: 9, y: 9 }, 'l0');
    expect(cam(dup, 'cZ').attach).toBeUndefined();
    expect(syncAttached(dup).cameras.find((c) => c.id === 'cZ')!.transform.pos).toEqual({ x: 9, y: 9 });
  });
});
