import { describe, expect, it } from 'vitest';
import type { Scene } from './types';
import { editLightInBeat, lightStateAt, setLightCue } from './lights';
import { poseAt, poseAtBeat } from './playback';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;
const id = scene.lights[0]!.id;
const light = (s: Scene) => s.lights.find((l) => l.id === id)!;

describe('light cues', () => {
  it('a cue holds from its beat on; level and colour fade during playback, a switch waits for the beat', () => {
    let s = setLightCue(scene, id, 'b3', { intensity: 0.2, colorTempK: 3200, note: 'storm outside' });
    s = setLightCue(s, id, 'b4', { on: false });
    const base = light(scene);
    expect(lightStateAt(s, light(s), 1)).toMatchObject({ on: true, intensity: base.intensity ?? 1 });
    expect(lightStateAt(s, light(s), 2)).toEqual({ on: true, intensity: 0.2, colorTempK: 3200, note: 'storm outside' });
    expect(lightStateAt(s, light(s), 3)).toMatchObject({ on: false, intensity: 0.2, note: undefined });
    const mid = lightStateAt(s, light(s), 1.5);
    expect(mid.intensity).toBeCloseTo(((base.intensity ?? 1) + 0.2) / 2);
    expect(lightStateAt(s, light(s), 2.5).on).toBe(true);
    // The posed scene carries the values, so the plan and the inspector show them.
    expect(light(poseAtBeat(s, 'b4')).on).toBe(false);
    expect(light(poseAt(s, 2)).colorTempK).toBe(3200);
  });

  it('clearing every part of a cue removes it', () => {
    const s = setLightCue(setLightCue(scene, id, 'b2', { on: false }), id, 'b2', { on: undefined });
    expect(light(s).cues).toBeUndefined();
  });

  it('edits with a beat picked become that beat\'s cue; the first beat and no beat change the light as placed', () => {
    const cued = editLightInBeat(scene, id, { intensity: 0.5, on: false }, 'b2');
    expect(light(cued).cues).toEqual([{ beatId: 'b2', intensity: 0.5, on: false }]);
    expect(light(cued).intensity).toBe(light(scene).intensity);
    const placed = editLightInBeat(scene, id, { intensity: 0.5, on: false }, 'b1');
    expect(light(placed)).toMatchObject({ intensity: 0.5, on: false });
    expect(light(editLightInBeat(placed, id, { on: true }, null))).not.toHaveProperty('on');
  });
});
