import { describe, expect, it } from 'vitest';
import { arcLength, arcPoint, arcPoints, arcTangent, bendFromPoint } from './arc';
import type { Vec2 } from './types';

const a = { x: 0, y: 0 };
const b = { x: 4, y: 0 };
const near = (p: Vec2, q: Vec2) => {
  expect(p.x).toBeCloseTo(q.x, 6);
  expect(p.y).toBeCloseTo(q.y, 6);
};

describe('arc geometry', () => {
  it('is straight when bend is 0', () => {
    near(arcPoint(a, b, 0, 0.25), { x: 1, y: 0 });
    expect(arcPoints(a, b, 0)).toEqual([a, b]);
    expect(arcLength(a, b, 0)).toBeCloseTo(4, 6);
  });

  it('passes through both keys and the apex (+ bulges left of travel, which is −y for travel +x)', () => {
    near(arcPoint(a, b, 1, 0), a);
    near(arcPoint(a, b, 1, 1), b);
    near(arcPoint(a, b, 1, 0.5), { x: 2, y: -1 });
    near(arcPoint(a, b, -1, 0.5), { x: 2, y: 1 });
  });

  it('is a circle, so an orbit keeps its distance', () => {
    for (const p of arcPoints(a, b, 2, 8)) expect(Math.hypot(p.x - 2, p.y)).toBeCloseTo(2, 6);
    expect(arcPoints(a, b, 2, 8)).toHaveLength(9);
    expect(arcLength(a, b, 2)).toBeCloseTo(2 * Math.PI, 6);
  });

  it('goes past a semicircle without flipping', () => {
    near(arcPoint(a, b, 3, 0.5), { x: 2, y: -3 });
    near(arcPoint(a, b, 3, 1), b);
  });

  it('gives the travel direction along the arc', () => {
    expect(arcTangent(a, b, 2, 0)).toBeCloseTo(-Math.PI / 2, 6);
    expect(arcTangent(a, b, 2, 0.5)).toBeCloseTo(0, 6);
    expect(arcTangent(a, b, 2, 1)).toBeCloseTo(Math.PI / 2, 6);
    expect(arcTangent(a, { x: 0, y: 3 }, 0, 0.3)).toBeCloseTo(Math.PI / 2, 6);
  });

  it('stands still on a zero chord', () => {
    const p = { x: 1, y: 1 };
    for (const u of [0, 0.3, 1]) near(arcPoint(p, p, 1, u), p);
    expect(arcLength(p, p, 1)).toBe(0);
  });

  it('caps the bend at the chord, so a key dragged close to the one before makes no loop', () => {
    const c = { x: 0.1, y: 0 };
    expect(arcLength(a, c, 2)).toBeCloseTo(arcLength(a, c, 0.1), 6);
    near(arcPoint(a, c, -2, 0.5), { x: 0.05, y: 0.1 });
  });

  it('turns a drag point into a signed bend, snapping straight near the line', () => {
    expect(bendFromPoint(a, b, { x: 2, y: -1.5 })).toBeCloseTo(1.5, 6);
    expect(bendFromPoint(a, b, { x: 1, y: 0.8 })).toBeCloseTo(-0.8, 6);
    expect(bendFromPoint(a, b, { x: 2, y: 0.03 })).toBe(0);
    expect(bendFromPoint(a, a, { x: 2, y: 1 })).toBe(0);
  });
});
