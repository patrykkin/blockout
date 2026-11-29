import { describe, expect, it } from 'vitest';
import { behindWedge, clearSpot, convexHull, occluders, standingReach, sweptViews, visibleFrustum } from './sight';
import { addCamera, cameraFov, frustum, updateCamera } from './camera';
import { addOpening, addWall, updateEnv } from './walls';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const empty: Scene = { ...(JSON.parse(example) as Scene), environment: [], actors: [], cameras: [], groups: [] };
const cam = (s: Scene) => s.cameras[0]!;
const far = (pts: { x: number }[]) => Math.max(...pts.map((p) => p.x));

describe('line of sight', () => {
  const s0 = addCamera(empty, 'c1', { x: 0, y: 0 }, 'l0'); // looks along +x, 4 m reach
  const walled = addWall(s0, 'w1', 'l0', [{ x: 2, y: -5 }, { x: 2, y: 5 }]);

  it('is the plain triangle without walls', () => {
    expect(visibleFrustum(s0, cam(s0))).toEqual(frustum(s0, cam(s0)));
  });

  it('stops at a full wall, sees through glass', () => {
    expect(far(visibleFrustum(walled, cam(walled)))).toBeCloseTo(2);
    const glass = updateEnv(walled, 'w1', { type: 'glass' });
    expect(far(visibleFrustum(glass, cam(glass)))).toBeCloseTo(4);
  });

  it('sees through an opening, not through a closed door', () => {
    const s = updateEnv(addOpening(walled, 'd1', 'w1', 'door'), 'd1', { state: 'open' }); // centred on y = 0
    expect(occluders(s, 'l0')).toHaveLength(2);
    expect(far(visibleFrustum(s, cam(s)))).toBeCloseTo(4);
    expect(occluders(updateEnv(s, 'd1', { state: 'closed' }), 'l0')).toHaveLength(1);
    expect(occluders(addOpening(walled, 'win', 'w1', 'window'), 'l0')).toHaveLength(2);
  });

  it('reaches as far as asked, still stopping at walls (crew-safe zone)', () => {
    expect(far(visibleFrustum(s0, cam(s0), occluders(s0, 'l0'), 30))).toBeCloseTo(30);
    expect(far(visibleFrustum(walled, cam(walled), occluders(walled, 'l0'), 30))).toBeCloseTo(2);
  });

  it('has a 120° wedge behind the camera, reaching `length` straight back', () => {
    const [apex, a, b] = behindWedge(s0, cam(s0), 10);
    expect(apex).toEqual({ x: 0, y: 0 });
    expect(a).toEqual({ x: expect.closeTo(-10), y: expect.closeTo(Math.sqrt(3) * 10) });
    expect(b).toEqual({ x: expect.closeTo(-10), y: expect.closeTo(-Math.sqrt(3) * 10) });
  });
});

describe('camera spots for presets', () => {
  const room = addWall(empty, 'w1', 'l0', [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }, { x: 0, y: 0 }]);
  const subject = { x: 2, y: 2 };
  it('pulls a camera outside the room back inside, off the wall', () => {
    expect(clearSpot(room, 'l0', subject, { x: 2, y: 6 })).toEqual({ x: 2, y: expect.closeTo(3.7) });
    expect(clearSpot(room, 'l0', subject, { x: 2, y: 3 })).toEqual({ x: 2, y: 3 });
  });
  it('keeps 0.3 m from the wall itself when it comes at the wall at an angle', () => {
    const q = clearSpot(room, 'l0', subject, { x: 3.6, y: 3.9 }); // heading for the bottom wall at a slant
    expect(q.y).toBeCloseTo(3.7);
  });
  it('steps off furniture toward the subject', () => {
    const table = { kind: 'object' as const, id: 'o1', levelId: 'l0', libraryId: 'table', transform: { pos: { x: 2, y: 3.2 }, rot: 0, levelId: 'l0' }, size: { w: 1, d: 0.6, h: 0.75 } };
    const s = { ...room, environment: [...room.environment, table] };
    const q = clearSpot(s, 'l0', subject, { x: 2, y: 3.5 });
    expect(q.y).toBeLessThan(3.2 - 0.3 - 0.3 + 1e-9);
  });
});

describe('big sets', () => {
  it('walls far from the frustum change nothing (they are skipped)', () => {
    const s = addCamera(empty, 'c1', { x: 0, y: 0 }, 'l0', { kind: 'point', p: { x: 5, y: 0 } });
    const near = addWall(s, 'w1', 'l0', [{ x: 3, y: -5 }, { x: 3, y: 5 }]);
    const both = addWall(near, 'w2', 'l0', [{ x: 50, y: 50 }, { x: 60, y: 50 }]);
    expect(visibleFrustum(both, cam(both), occluders(both, 'l0'))).toEqual(visibleFrustum(near, cam(near), occluders(near, 'l0')));
    expect(visibleFrustum(addWall(s, 'w2', 'l0', [{ x: 50, y: 50 }, { x: 60, y: 50 }]), cam(s))).toEqual(frustum(s, cam(s)));
  });
});

describe('swept views', () => {
  const tri = (x: number) => [{ x, y: 0 }, { x: x + 1, y: 2 }, { x: x - 1, y: 2 }];

  it('hull keeps only the outer points', () => {
    expect(convexHull([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 0, y: 2 }])).toHaveLength(4);
  });

  it('joins each view to the next, leaving no gap; one view stays as it is', () => {
    const swept = sweptViews([tri(0), tri(3)]);
    expect(swept).toHaveLength(1);
    expect(swept[0]).toContainEqual({ x: 4, y: 2 });
    expect(swept[0]).toContainEqual({ x: -1, y: 2 });
    expect(sweptViews([tri(0)])).toEqual([tri(0)]);
  });
});

describe('who a camera can see standing', () => {
  const s0 = addCamera(empty, 'c1', { x: 0, y: 0 }, 'l0');
  const half = cameraFov(cam(s0), s0).v / 2;
  const posed = (height: number, tilt: number) => cam(updateCamera(s0, 'c1', { height, tilt }));
  const D30 = Math.PI / 6;

  it('a level camera sees to the horizon', () => {
    expect(standingReach(s0, posed(1.5, 0))).toBe(Infinity);
  });

  it('looking down: nobody beyond where the top of frame meets the floor', () => {
    expect(standingReach(s0, posed(3, -D30 - half))).toBeCloseTo(3 / Math.tan(D30));
  });

  it('looking up from low: nobody beyond where the bottom of frame clears their heads', () => {
    expect(standingReach(s0, posed(1, D30 + half), 1.9)).toBeCloseTo(0.9 / Math.tan(D30));
    expect(standingReach(s0, posed(2.5, D30 + half), 1.9)).toBe(0); // the whole frame is over their heads
  });
});
