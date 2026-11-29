import { describe, expect, it } from 'vitest';
import { camLetters, rollTogether, sceneNumber, setupLabelOf, setupsOf, splitFromSetup } from './setups';
import { addCamera } from './camera';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const empty: Scene = { ...(JSON.parse(example) as Scene), environment: [], actors: [], cameras: [], groups: [], lights: [] };
const four = ['c0', 'c1', 'c2', 'c3'].reduce((s, id, i) => addCamera(s, id, { x: i, y: 0 }, 'l0'), empty);
const n = sceneNumber(four);
const ids = (s: Scene) => s.cameras.map((c) => c.id);
const cam = (s: Scene, id: string) => s.cameras.find((c) => c.id === id)!;

describe('multi-camera setups', () => {
  it('makes every camera its own setup by default', () => {
    expect(setupsOf(four).map((g) => g.map((c) => c.id))).toEqual([['c0'], ['c1'], ['c2'], ['c3']]);
    expect(setupLabelOf(four, cam(four, 'c2'))).toBe(`${n}C`);
  });

  it('rolls cameras together as one setup, next to each other', () => {
    const s = rollTogether(four, ['c3', 'c1']);
    expect(ids(s)).toEqual(['c0', 'c1', 'c3', 'c2']);
    expect(setupsOf(s).map((g) => g.map((c) => c.id))).toEqual([['c0'], ['c1', 'c3'], ['c2']]);
    expect(setupLabelOf(s, cam(s, 'c1'))).toBe(`${n}B · A cam`);
    expect(setupLabelOf(s, cam(s, 'c3'))).toBe(`${n}B · B cam`);
    expect(setupLabelOf(s, cam(s, 'c2'))).toBe(`${n}C`);
  });

  it('gives camera letters only to cameras of a multi-camera setup', () => {
    const s = rollTogether(four, ['c3', 'c1']);
    expect([...camLetters(s)]).toEqual([['c1', 'A'], ['c3', 'B']]);
    expect(camLetters(four).size).toBe(0);
  });

  it('joins a camera to a setup that already rolls together', () => {
    const s = rollTogether(rollTogether(four, ['c0', 'c1']), ['c1', 'c2']);
    expect(setupsOf(s).map((g) => g.map((c) => c.id))).toEqual([['c0', 'c1', 'c2'], ['c3']]);
  });

  it('splits a camera off; the last one left is alone again', () => {
    const s = splitFromSetup(rollTogether(four, ['c0', 'c1']), 'c1');
    expect(setupsOf(s)).toHaveLength(4);
    expect(cam(s, 'c0').setup).toBeUndefined();
  });
});
