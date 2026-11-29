import { describe, expect, it } from 'vitest';
import { fitBounds, pinchView, zoomAt } from './view';

describe('plan view', () => {
  it('zooms around the cursor', () => {
    const vb = { x: 0, y: 0, w: 10, h: 10 };
    const z = zoomAt(vb, { x: 2, y: 8 }, 0.5);
    expect(z.w).toBe(5);
    expect((2 - z.x) / z.w).toBeCloseTo((2 - vb.x) / vb.w);
    expect((8 - z.y) / z.h).toBeCloseTo((8 - vb.y) / vb.h);
  });
  it('clamps zoom and fits bounds with a margin', () => {
    expect(zoomAt({ x: 0, y: 0, w: 2, h: 2 }, { x: 0, y: 0 }, 0.01).w).toBe(1);
    expect(fitBounds({ minX: 0, minY: 0, maxX: 8, maxY: 6 })).toEqual({ x: -1, y: -1, w: 10, h: 8 });
  });
  it('leaves room at the bottom for the bars over the plan', () => {
    // the beat bar and timeline sit over the lowest quarter of the plan: the scene fits above them
    expect(fitBounds({ minX: 0, minY: 0, maxX: 8, maxY: 6 }, 1, 0.25)).toEqual({ x: -1, y: -1, w: 10, h: 8 / 0.75 });
  });
});

describe('pinchView', () => {
  // 50 px per metre, viewBox origin drawn at client (100, 20): world (5, 5) is at client (350, 270).
  const v0 = { x: 0, y: 0, w: 10, h: 10 };
  const m = { a: 50, d: 50, e: 100, f: 20 };
  const w = { x: 5, y: 5 };
  it('spreading the fingers zooms in around the point under them', () => {
    const v = pinchView(v0, m, w, 100, 200, { x: 350, y: 270 });
    expect(v).toEqual({ x: 2.5, y: 2.5, w: 5, h: 5 });
    // world (5, 5) still sits under the fingers at 100 px per metre
    expect(100 + (w.x - v.x) * 100).toBe(350);
  });
  it('moving both fingers pans the plan with them', () => {
    expect(pinchView(v0, m, w, 100, 100, { x: 400, y: 270 })).toEqual({ x: -1, y: 0, w: 10, h: 10 });
  });
});
