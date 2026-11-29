import { describe, expect, it } from 'vitest';
import { addCamera, aimCamera, aimPoint, cameraFov, cameraRot, frustum, moveCamera, moveStats, nextRig, sensorModeOf, setMoveType, setCameraGroup, setCameraRig, setCameraRot, setCameraSensor, setLens, setZoom, shotInfo, updateCamera } from './camera';
import { setTransform } from './scene';
import { DEG } from './optics';
import { RIGS } from './defaults';
import type { Camera, RigDef, Scene, SensorDef } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;
const cam = (s: Scene, id: string) => s.cameras.find((c) => c.id === id) as Camera;

describe('camera optics', () => {
  it('uses the sensor mode and lens for FOV', () => {
    expect(cameraFov(cam(scene, 'cB')).h * DEG).toBeCloseTo(31.3, 1); // ALEXA 35 OG, 50 mm
  });

  it('classifies the OTS as in the design (~2.7 m, MS)', () => {
    const info = shotInfo(scene, cam(scene, 'cB'))!;
    expect(info.distance).toBeCloseTo(2.74, 1);
    expect(info.size).toBe('MS');
    expect(shotInfo(scene, { ...cam(scene, 'cB'), target: { kind: 'none' } })).toBeNull();
  });
});

describe('auto-aim', () => {
  it('aims at an actor, the centre of a group, or a point', () => {
    expect(aimPoint(scene, cam(scene, 'cB'))).toEqual({ x: 3.1, y: 3 });
    expect(aimPoint(scene, cam(scene, 'cA'))).toEqual({ x: 4, y: 3 });
    expect(aimPoint(scene, { ...cam(scene, 'cA'), target: { kind: 'point', p: { x: 1, y: 1 } } })).toEqual({ x: 1, y: 1 });
  });

  it('follows the actor when the actor moves', () => {
    const moved = setTransform(scene, 'mara', { pos: { x: 5.8, y: 1 } }); // straight above cB
    expect(cameraRot(moved, cam(moved, 'cB'))).toBeCloseTo(-Math.PI / 2);
  });

  it('manual rotation breaks the aim; re-aiming stores the new facing', () => {
    const s = setCameraRot(scene, 'cB', 1);
    expect(cam(s, 'cB').target).toEqual({ kind: 'none' });
    expect(cameraRot(s, cam(s, 'cB'))).toBe(1);
    const back = aimCamera(s, 'cB', { kind: 'actor', id: 'jonas' });
    expect(cam(back, 'cB').transform.rot).toBeCloseTo(Math.atan2(3 - 3.45, 4.9 - 5.8));
  });

  it('draws the frustum symmetric around the aim, past the subject', () => {
    const c = cam(scene, 'cC');
    const [apex, l, r] = frustum(scene, c);
    expect(apex).toEqual({ x: 2.2, y: 3.45 });
    expect(Math.hypot(l.x - apex.x, l.y - apex.y)).toBeCloseTo(Math.hypot(r.x - apex.x, r.y - apex.y));
    const mid = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 };
    expect(Math.atan2(mid.y - apex.y, mid.x - apex.x)).toBeCloseTo(cameraRot(scene, c));
    expect(Math.hypot(mid.x - apex.x, mid.y - apex.y)).toBeGreaterThan(shotInfo(scene, c)!.distance);
  });
});

describe('camera edits', () => {
  it('adds a camera aimed at an actor', () => {
    const s = addCamera(scene, 'c1', { x: 3.1, y: 5 }, 'l0', { kind: 'actor', id: 'mara' });
    const c = cam(s, 'c1');
    expect(c.transform.rot).toBeCloseTo(-Math.PI / 2);
    expect(c.lens.focal).toBe(32);
  });

  it('changes lens, cycles rigs, edits fields', () => {
    expect(cam(setLens(scene, 'cB', 85), 'cB').lens).toEqual({ kind: 'prime', focal: 85, squeeze: 1 });
    expect(cam(nextRig(scene, 'cA'), 'cA').rig.rigId).toBe(RIGS[1]!.id);
    const last = updateCamera(scene, 'cA', { rig: { rigId: RIGS.at(-1)!.id } });
    expect(cam(nextRig(last, 'cA'), 'cA').rig.rigId).toBe(RIGS[0]!.id);
    expect(cam(updateCamera(scene, 'cA', { height: 0.3 }), 'cA').height).toBe(0.3);
  });

  it('joins and leaves a coverage group', () => {
    expect(cam(setCameraGroup(scene, 'cA', undefined), 'cA').groupId).toBeUndefined();
    expect('groupId' in cam(setCameraGroup(scene, 'cA', undefined), 'cA')).toBe(false);
    expect(cam(setCameraGroup(scene, 'cA', 'g2'), 'cA').groupId).toBe('g2');
  });
});

describe('zoom lenses', () => {
  it('switches to a zoom, keeps the focal in range, and back to a prime', () => {
    let s = setZoom(scene, 'cB', { min: 70, max: 24 }); // swapped ends are fine
    expect(cam(s, 'cB').lens).toEqual({ kind: 'zoom', min: 24, max: 70, focal: 50, squeeze: 1 });
    s = setLens(s, 'cB', 100);
    expect(cam(s, 'cB').lens.focal).toBe(70);
    expect(cam(setZoom(s, 'cB', null), 'cB').lens).toEqual({ kind: 'prime', focal: 70, squeeze: 1 });
  });
});

describe('setup order', () => {
  it('moves a camera to another index; out of range clamps', () => {
    const ids = (s: Scene) => s.cameras.map((c) => c.id);
    expect(ids(moveCamera(scene, 'cC', 0))).toEqual(['cC', 'cA', 'cB']);
    expect(ids(moveCamera(scene, 'cA', 9))).toEqual(['cB', 'cC', 'cA']);
    expect(moveCamera(scene, 'cB', 1)).toBe(scene);
  });
});

describe('camera moves', () => {
  it('keys a camera path per beat, travels it in playback, measures it', async () => {
    const { setPathKey, removePathKey } = await import('./actors');
    const { poseAt } = await import('./playback');
    const { setBeatTiming } = await import('./beats');
    const c = (s: Scene) => s.cameras.find((x) => x.id === 'cA')!; // at (4, 5.6)
    let s = setPathKey(scene, 'cA', 'b3', { x: 4, y: 4.6 });
    expect(c(s).move).toEqual({ type: 'static', path: [{ beatId: 'b3', pos: { x: 4, y: 4.6 } }] });
    expect(c(poseAt(s, 2)).transform.pos).toEqual({ x: 4, y: 4.6 }); // beat 3 = t 2
    expect(c(poseAt(s, 0)).transform.pos).toEqual({ x: 4, y: 5.6 });
    expect(moveStats(s, c(s)).length).toBeCloseTo(1);
    s = setBeatTiming(setBeatTiming(s, 'b1', { start: 0 }), 'b3', { start: 4 });
    expect(moveStats(s, c(s))).toMatchObject({ seconds: 4, speed: expect.closeTo(0.25) });
    s = setMoveType(s, 'cA', 'push-in');
    expect(c(removePathKey(s, 'cA', 'b3')).move).toEqual({ type: 'push-in' });
    expect(c(removePathKey(setMoveType(s, 'cA', 'static'), 'cA', 'b3')).move).toBeUndefined();
  });

  it('measures a bent travel along its arc; straight paths measure as before', async () => {
    const { setPathBend, setPathKey } = await import('./actors');
    const c = (s: Scene) => s.cameras.find((x) => x.id === 'cA')!; // at (4, 5.6)
    let s = setPathKey(setPathKey(scene, 'cA', 'b1', { x: 4, y: 5.6 }), 'cA', 'b2', { x: 8, y: 5.6 });
    s = setPathBend(s, 'cA', 'b2', 2); // semicircle over a 4 m chord
    expect(moveStats(s, c(s)).length).toBeCloseTo(2 * Math.PI, 6);
    const straight = setPathKey(setPathKey(scene, 'cA', 'b1', { x: 4, y: 4 }), 'cA', 'b3', { x: 6, y: 4 });
    for (const cam of straight.cameras) {
      let at = cam.transform.pos;
      let sum = 0;
      for (const k of cam.move?.path ?? []) {
        sum += Math.hypot(k.pos.x - at.x, k.pos.y - at.y);
        at = k.pos;
      }
      expect(moveStats(straight, cam).length).toBeCloseTo(sum, 9);
    }
  });
});

describe('project sensors and rigs with own dimensions', () => {
  const own: SensorDef = { id: 'own-vv', label: 'Own VistaVision', modes: [{ id: 'full', label: 'Full', widthMm: 36, heightMm: 24 }] };
  const jib: RigDef = { id: 'own-jib', label: 'Our jib', heightMin: 0.5, heightMax: 4, crew: 2, setupMinutes: 30 };

  it('an own sensor travels with the scene, so FOV is right without the project', () => {
    const s = setCameraSensor(scene, 'cB', own, 'full');
    expect(cam(s, 'cB')).toMatchObject({ sensorId: 'own-vv', sensorModeId: 'full' });
    expect(s.sensors).toEqual([own]);
    expect(sensorModeOf(cam(s, 'cB'), s).widthMm).toBe(36);
    expect(cameraFov(cam(s, 'cB'), s).h * DEG).toBeCloseTo(39.6, 1); // 36 mm wide at 50 mm
    expect(setCameraSensor(s, 'cC', own, 'full').sensors).toHaveLength(1); // one copy per scene
  });

  it('a shipped sensor is not copied, and an unknown one falls back to the first shipped', () => {
    expect(setCameraSensor(scene, 'cB', { id: 'alexa35', label: '', modes: [] }, 'og').sensors).toBeUndefined();
    expect(sensorModeOf({ ...cam(scene, 'cB'), sensorId: 'gone' }, scene).widthMm).toBeGreaterThan(0);
  });

  it('an own rig travels with the scene, also when R picks it', () => {
    expect(setCameraRig(scene, 'cB', jib).rigs).toEqual([jib]);
    const viaR = nextRig({ ...scene, cameras: scene.cameras.map((c) => (c.id === 'cB' ? { ...c, rig: { ...c.rig, rigId: RIGS[0]!.id } } : c)) }, 'cB', [RIGS[0]!, jib]);
    expect(cam(viaR, 'cB').rig.rigId).toBe('own-jib');
    expect(viaR.rigs).toEqual([jib]);
  });
});
