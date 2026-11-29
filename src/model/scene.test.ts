import { describe, expect, it } from 'vitest';
import { canDuplicate, duplicatePrefix, duplicateAt, findTransform, idsInRect, moveMany, openingSpan, sceneBounds, setTransform } from './scene';
import type { Opening, Scene, Wall } from './types';
import { addNote } from './walls';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;

describe('scene edits', () => {
  it('moves one object and shares everything else', () => {
    const next = setTransform(scene, 'mara', { pos: { x: 1, y: 2 } });
    expect(findTransform(next, 'mara')?.pos).toEqual({ x: 1, y: 2 });
    expect(findTransform(next, 'mara')?.rot).toBe(0);
    expect(next.actors[1]).toBe(scene.actors[1]);
    expect(next.cameras).toBe(scene.cameras);
    expect(findTransform(scene, 'mara')?.pos).toEqual({ x: 3.1, y: 3 }); // original untouched
  });

  it('rotates environment objects and cameras', () => {
    expect(findTransform(setTransform(scene, 't1', { rot: 1 }), 't1')?.rot).toBe(1);
    expect(findTransform(setTransform(scene, 'cB', { rot: 2 }), 'cB')?.rot).toBe(2);
  });

  it('ignores ids without a transform', () => {
    expect(setTransform(scene, 'w1', { rot: 1 })).toBe(scene);
    expect(setTransform(scene, 'nope', { rot: 1 })).toBe(scene);
    expect(setTransform(scene, 'p1', { rot: 1 })).toBe(scene); // prop held by an actor
  });

  it('measures the level extent', () => {
    expect(sceneBounds(scene, 'l0')).toEqual({ minX: 0, minY: 0, maxX: 8.6, maxY: 6 });
    expect(sceneBounds(scene, 'missing')).toBeNull();
  });
});

describe('openings', () => {
  const wall = scene.environment.find((e) => e.id === 'w1') as Wall;
  it('places a door along its segment, inward toward the room', () => {
    const span = openingSpan(wall, scene.environment.find((e) => e.id === 'd1') as Opening)!;
    expect(span.start).toEqual({ x: 0.6, y: 0 });
    expect(span.end.x).toBeCloseTo(1.5);
    expect(span.inward.x).toBeCloseTo(0);
    expect(span.inward.y).toBe(1);
  });
  it('rejects a segment index past the wall', () => {
    expect(openingSpan(wall, { ...(scene.environment[1] as Opening), segment: 9 })).toBeNull();
  });

  it('finds movable objects inside a marquee', () => {
    const ids = idsInRect(scene, 'l0', { x: 4.5, y: 3.2 }, { x: 2.5, y: 2.5 }); // corners in any order
    expect(ids).toContain('mara');
    expect(ids).toContain('t1');
    expect(ids).not.toContain('cA');
    expect(idsInRect(scene, 'other-level', { x: 0, y: 0 }, { x: 9, y: 9 })).toEqual([]);
  });

  it('moves a multi-selection by one offset', () => {
    const s = moveMany(scene, ['mara', 'cA', 'w1', 'd1'], { x: 1, y: -0.5 });
    expect(findTransform(s, 'mara')!.pos).toEqual({ x: 4.1, y: 2.5 });
    expect(findTransform(s, 'cA')!.pos).toEqual({ x: 5, y: 5.1 });
    const wall = s.environment.find((e) => e.id === 'w1') as Wall;
    expect(wall.points[0]).toEqual({ x: 1, y: -0.5 });
    expect(s.environment.find((e) => e.id === 'd1')).toBe(scene.environment.find((e) => e.id === 'd1'));
  });

  it('carries a point-aimed camera\'s aim point along in a multi-move', () => {
    const aimed = { ...scene, cameras: scene.cameras.map((c) => (c.id === 'cA' ? { ...c, target: { kind: 'point' as const, p: { x: 4, y: 3 } } } : c)) };
    const s = moveMany(aimed, ['cA', 'mara'], { x: 1, y: 0 });
    expect(s.cameras.find((c) => c.id === 'cA')!.target).toEqual({ kind: 'point', p: { x: 5, y: 3 } });
  });
});

describe('duplicate', () => {
  const at = { x: 1, y: 1 };
  it('copies an actor without their path', () => {
    const s = duplicateAt(scene, 'mara', 'a9', at, 'l0');
    const a = s.actors.find((x) => x.id === 'a9')!;
    expect(a).toMatchObject({ name: 'MARA copy', transform: { pos: at, levelId: 'l0' } });
    expect(a.path).toBeUndefined();
  });

  it('copies a camera aimed from its new spot, a held prop onto the floor', () => {
    const c = duplicateAt(scene, 'cB', 'c9', at, 'l0').cameras.at(-1)!;
    expect(c.target).toEqual({ kind: 'actor', id: 'mara' });
    expect(c.transform.rot).toBeCloseTo(Math.atan2(2, 2.1));
    const p = duplicateAt(scene, 'p1', 'p9', at, 'l0').props.at(-1)!;
    expect(p).toMatchObject({ id: 'p9', name: 'Mug copy', transform: { pos: at } });
    expect(p.attachedTo).toBeUndefined();
  });

  it('knows what it can copy and the id prefix of the copy', () => {
    expect(['mara', 'cB', 'p1', 'lp1'].map((id) => canDuplicate(scene, id))).toEqual([true, true, true, true]);
    expect(canDuplicate(scene, 'w1')).toBe(false);
    expect(['mara', 'cB', 'p1', 'lp1'].map((id) => duplicatePrefix(scene, id))).toEqual(['a', 'c', 'p', 'lt']);
  });

  it('copies a plan note with its text, on the level it is pasted to', () => {
    const s = addNote(scene, 'n1', { x: 1, y: 1 }, 'l0', 'Hide the cable');
    expect(canDuplicate(s, 'n1')).toBe(true);
    expect(duplicatePrefix(s, 'n1')).toBe('n');
    expect(duplicateAt(s, 'n1', 'n2', at, 'l0').environment.at(-1)).toEqual({ kind: 'note', id: 'n2', levelId: 'l0', transform: { pos: at, rot: 0, levelId: 'l0' }, text: 'Hide the cable' });
  });

  it('leaves walls and unknown ids alone', () => {
    expect(duplicateAt(scene, 'w1', 'w9', at, 'l0')).toBe(scene);
    expect(duplicateAt(scene, 'nope', 'x9', at, 'l0')).toBe(scene);
  });
});
