import { describe, expect, it } from 'vitest';
import { addBeat, deleteBeat, moveBeat, renameBeat, setBeatTiming } from './beats';
import { addQte } from './game';
import { setPathBend, setPathKey } from './actors';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;

describe('beats', () => {
  const bent = () => {
    const s = setPathKey(setPathKey(setPathKey(scene, 'mara', 'b1', { x: 1, y: 1 }), 'mara', 'b2', { x: 3, y: 1 }), 'mara', 'b3', { x: 5, y: 1 });
    return setPathBend(setPathBend(s, 'mara', 'b2', 0.5), 'mara', 'b3', 1);
  };
  const bends = (x: Scene) => Object.fromEntries(x.actors.find((a) => a.id === 'mara')!.path!.map((k) => [k.beatId, k.bend]));

  it('reordering beats straightens the segments whose start key changed', () => {
    expect(bends(moveBeat(bent(), 'b3', -1))).toEqual({ b1: undefined, b3: undefined, b2: undefined });
    expect(bends(moveBeat(bent(), 'b4', -1))).toEqual({ b1: undefined, b2: 0.5, b3: 1 }); // mara has no key in b4: nothing moves
  });

  it('deleting a beat straightens the segment that now joins its neighbours', () => {
    expect(bends(deleteBeat(bent(), 'b2'))).toEqual({ b1: undefined, b3: undefined });
  });

  it('adds a beat after the last one with a free id', () => {
    const { scene: s, id } = addBeat(scene);
    expect(id).toBe('b5');
    expect(s.beats.at(-1)).toEqual({ id: 'b5', index: 5, label: 'Beat 5' });
    expect(addBeat(s).scene.beats.at(-1)!.index).toBe(6);
  });

  it('renames a beat', () => {
    expect(renameBeat(scene, 'b2', 'Siada').beats[1]!.label).toBe('Siada');
  });

  it('moves a beat and keeps path keys in beat order', () => {
    const s = moveBeat(scene, 'b2', -1);
    expect(s.beats.find((b) => b.id === 'b2')!.index).toBe(1);
    expect(s.beats.find((b) => b.id === 'b1')!.index).toBe(2);
    expect(s.actors.find((a) => a.id === 'mara')!.path!.map((k) => k.beatId)).toEqual(['b2', 'b1']);
    expect(moveBeat(scene, 'b1', -1)).toBe(scene); // already first
  });

  it('deletes a beat with every reference and renumbers the rest', () => {
    const withQte = addQte(scene, 'b1', { x: 1, y: 1 }, 'l0').scene;
    const s = deleteBeat(withQte, 'b1');
    expect(s.beats.map((b) => [b.id, b.index])).toEqual([['b2', 1], ['b3', 2], ['b4', 3]]);
    expect(s.actors.find((a) => a.id === 'mara')!.path!.map((k) => k.beatId)).toEqual(['b2']);
    expect(s.props.find((p) => p.id === 'p1')!.states).toEqual({ b4: 'empty' });
    expect(s.game!.qtes).toEqual([]);
    expect(deleteBeat(s, 'b2').groups[0]!.beatIds).toEqual(['b3', 'b4']);
  });

  it('keeps the last beat', () => {
    let s = scene;
    for (const id of ['b1', 'b2', 'b3', 'b4']) s = deleteBeat(s, id);
    expect(s.beats.map((b) => b.id)).toEqual(['b4']);
  });

  it('sets and clears beat timing', () => {
    const s = setBeatTiming(scene, 'b1', { start: 0, duration: 4.5 });
    expect(s.beats[0]).toMatchObject({ start: 0, duration: 4.5 });
    expect(setBeatTiming(s, 'b1', { duration: undefined }).beats[0]).not.toHaveProperty('duration');
    expect(setBeatTiming(s, 'b1', { start: -1 }).beats[0]).not.toHaveProperty('start');
  });
});
