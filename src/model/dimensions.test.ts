import { describe, expect, it } from 'vitest';
import { formatMetres, legLength, parseLength, pathLength, pointAtDistance, segmentLengths } from './dimensions';
import type { Scene } from './types';

describe('formatMetres', () => {
  it('metres with centimetres', () => {
    expect(formatMetres(4.2)).toBe('4.20 m');
    expect(formatMetres(0.005)).toBe('0.01 m');
    expect(formatMetres(12)).toBe('12.00 m');
  });
});

describe('parseLength', () => {
  it('reads a typed length; a comma works as the decimal point (Polish keyboards)', () => {
    expect(parseLength('4.2')).toBe(4.2);
    expect(parseLength('4,25')).toBe(4.25);
    expect(parseLength('12')).toBe(12);
  });

  it('null for nothing, zero or text that is not a length', () => {
    expect(parseLength('')).toBeNull();
    expect(parseLength('0')).toBeNull();
    expect(parseLength('.')).toBeNull();
    expect(parseLength('1.2.3')).toBeNull();
  });
});

describe('segmentLengths', () => {
  it('one length per segment of the outline', () => {
    expect(segmentLengths([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }, { x: 0, y: 0 }])).toEqual([3, 4, 5]);
    expect(segmentLengths([{ x: 0, y: 0 }])).toEqual([]);
  });
});

describe('pointAtDistance', () => {
  it('the point at a length from `from`, in the direction of `toward`', () => {
    const p = pointAtDistance({ x: 1, y: 1 }, { x: 4, y: 5 }, 10);
    expect(p.x).toBeCloseTo(7);
    expect(p.y).toBeCloseTo(9);
  });

  it('no direction yet (pointer on the start point): along +x', () => {
    expect(pointAtDistance({ x: 1, y: 1 }, { x: 1, y: 1 }, 2)).toEqual({ x: 3, y: 1 });
  });
});

describe('walking distances', () => {
  const scene = { beats: [{ id: 'b2', index: 2 }, { id: 'b1', index: 1 }, { id: 'b3', index: 3 }] } as unknown as Scene;
  const at = (x: number, y: number) => ({ pos: { x, y }, rot: 0, levelId: 'l0' });
  const actor = { transform: at(0, 0), path: [{ beatId: 'b3', pos: { x: 3, y: 8 } }, { beatId: 'b2', pos: { x: 3, y: 4 } }] };

  it('legLength: the walk into a beat from where the actor stood in the beat before', () => {
    expect(legLength(scene, actor, 'b1')).toBe(0); // first beat: nowhere to come from
    expect(legLength(scene, actor, 'b2')).toBeCloseTo(5);
    expect(legLength(scene, actor, 'b3')).toBeCloseTo(4);
    expect(legLength(scene, actor, 'nope')).toBe(0);
  });

  it('pathLength: every leg added up; no path = 0', () => {
    expect(pathLength(scene, actor)).toBeCloseTo(9);
    expect(pathLength(scene, { transform: at(1, 1) })).toBe(0);
  });

  it('a bent leg is longer than the straight line (same arc as playback)', () => {
    const bent = { transform: at(0, 0), path: [{ beatId: 'b2', pos: { x: 0, y: 0 } }, { beatId: 'b3', pos: { x: 4, y: 0 }, bend: 2 }] };
    expect(legLength(scene, bent, 'b3')).toBeCloseTo(Math.PI * 2); // half circle of radius 2
  });
});
