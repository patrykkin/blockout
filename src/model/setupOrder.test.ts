import { describe, expect, it } from 'vitest';
import { applySetupOrder, bestSetupOrder, orderCost, setupChange, shootFirst } from './setupOrder';
import { addCamera, aimCamera, setCameraRot, updateCamera } from './camera';
import { rollTogether } from './setups';
import { addLight } from './lights';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const empty: Scene = { ...(JSON.parse(example) as Scene), environment: [], actors: [], cameras: [], groups: [], lights: [] };
const cam = (s: Scene, id: string) => s.cameras.find((c) => c.id === id)!;
const ids = (s: Scene) => s.cameras.map((c) => c.id);

/** Cameras along y, facing +x (rot 0) or -x (rot π). */
function setups(facings: number[]): Scene {
  return facings.reduce((s, rot, i) => setCameraRot(addCamera(s, `c${i}`, { x: 0, y: i * 3 }, 'l0'), `c${i}`, rot), empty);
}

describe('setup changes', () => {
  it('counts a turnaround when the next camera looks the other way', () => {
    const s = setups([0, Math.PI]);
    expect(setupChange(s, [cam(s, 'c0')], [cam(s, 'c1')])).toMatchObject({ turnaround: true, relight: false, rig: false, changes: 1, minutes: 15 });
    const same = setups([0, 0.3]);
    expect(setupChange(same, [cam(same, 'c0')], [cam(same, 'c1')]).changes).toBe(0);
  });

  it('counts a rig change as the new rig setup time plus 10 min', () => {
    const s = updateCamera(setups([0, 0]), 'c1', { rig: { rigId: 'slider' } });
    expect(setupChange(s, [cam(s, 'c0')], [cam(s, 'c1')])).toMatchObject({ rig: true, changes: 1, minutes: 20 });
  });

  it('counts a relight when the next camera sees a light the last one did not', () => {
    // c1 turns 60° (no turnaround) toward a light c0 can't see.
    let s = addCamera(addCamera(empty, 'c0', { x: 0, y: 0 }, 'l0'), 'c1', { x: 0, y: 0 }, 'l0');
    s = setCameraRot(s, 'c1', Math.PI / 3);
    s = addLight(s, 'lt', { x: 2.5, y: 4.33 }, 'l0');
    expect(setupChange(s, [cam(s, 'c0')], [cam(s, 'c1')])).toMatchObject({ turnaround: false, relight: true, minutes: 15 });
    expect(setupChange(s, [cam(s, 'c1')], [cam(s, 'c0')]).relight).toBe(false); // the light leaves the frame: nothing to move
  });
});

describe('best setup order', () => {
  it('shoots one direction, then turns round once', () => {
    const s = setups([0, Math.PI, 0, Math.PI]);
    expect(orderCost(s, ids(s)).changes).toBe(3);
    const best = bestSetupOrder(s);
    expect(orderCost(s, best)).toEqual({ changes: 1, minutes: 15 });
    expect([...best].sort()).toEqual(ids(s).sort());
  });

  it('keeps the current order when nothing is better', () => {
    const s = setups([0, 0, Math.PI]);
    expect(bestSetupOrder(s)).toEqual(['c0', 'c1', 'c2']);
  });

  it('never does worse than the current order on the example scene', () => {
    const s = JSON.parse(example) as Scene;
    const best = bestSetupOrder(s);
    expect([...best].sort()).toEqual(ids(s).sort());
    expect(orderCost(s, best).changes).toBeLessThanOrEqual(orderCost(s, ids(s)).changes);
  });

  it('starts with the master (widest frame) even when it costs a change', () => {
    // c1 looks the other way from far back: the master. c0 and c2 are close-ups facing +x.
    let s = setups([0, Math.PI, 0]);
    s = aimCamera(s, 'c0', { kind: 'point', p: { x: 1, y: 0 } });
    s = aimCamera(s, 'c2', { kind: 'point', p: { x: 1, y: 6 } });
    s = aimCamera(setCameraRot(s, 'c1', 0), 'c1', { kind: 'point', p: { x: -12, y: 3 } });
    expect(bestSetupOrder(s)[0]).toBe('c1');
  });

  it('starts with the setup marked Shoot first instead of the master; unmarking frees it', () => {
    let s = setups([0, Math.PI, 0]);
    s = aimCamera(s, 'c0', { kind: 'point', p: { x: 1, y: 0 } });
    s = aimCamera(s, 'c2', { kind: 'point', p: { x: 1, y: 6 } });
    s = aimCamera(setCameraRot(s, 'c1', 0), 'c1', { kind: 'point', p: { x: -12, y: 3 } });
    const first = shootFirst(s, 'c2');
    expect(first.firstSetup).toBe('c2');
    expect(ids(first)[0]).toBe('c2'); // moved to the top at once
    expect(bestSetupOrder(first)[0]).toBe('c2');
    expect(shootFirst(first, 'c2').firstSetup).toBeUndefined();
    expect(bestSetupOrder({ ...s, firstSetup: 'gone' })[0]).toBe('c1'); // a deleted camera: the master again
  });

  it('moves cameras that roll together as one setup', () => {
    const s = rollTogether(setups([0, Math.PI, 0, Math.PI]), ['c1', 'c3']);
    const best = bestSetupOrder(s);
    expect(Math.abs(best.indexOf('c1') - best.indexOf('c3'))).toBe(1);
    expect(orderCost(s, best).changes).toBe(1);
  });

  it('reorders the cameras (setup letters follow)', () => {
    const s = setups([0, Math.PI, 0]);
    expect(ids(applySetupOrder(s, ['c0', 'c2', 'c1']))).toEqual(['c0', 'c2', 'c1']);
  });
});
