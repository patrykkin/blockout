import { describe, expect, it } from 'vitest';
import { addFlight, addNote, addContour, addLevelEdge, edgeTicks, addOpening, addWall, constrainAngle, insertPointAt, insertShapePoint, resizeOpening, extendShape, openEndNear, isClosed, removeShapePoint, setShapePoint, slideOpening, snapPoint, translateShape, updateEnv } from './walls';
import type { Contour, LevelEdge, Opening, Scene, Wall } from './types';
import { findTransform, setTransform } from './scene';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;
const env = <T,>(s: Scene, id: string) => s.environment.find((e) => e.id === id) as T;

describe('walls', () => {
  it('adds a wall and a contour with defaults', () => {
    const s = addContour(addWall(scene, 'w2', 'l0', [{ x: 0, y: 0 }, { x: 2, y: 0 }]), 'k1', 'l0', [{ x: 0, y: 1 }, { x: 1, y: 1 }], 0.5);
    expect(env<Wall>(s, 'w2')).toMatchObject({ kind: 'wall', thickness: 0.15, height: 2.7, type: 'full' });
    expect(env<Contour>(s, 'k1').elevation).toBe(0.5);
  });

  it('knows closed outlines', () => {
    expect(isClosed(env<Wall>(scene, 'w1').points)).toBe(true);
    expect(isClosed([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }])).toBe(false); // a there-and-back line, not a room
  });

  it('moves a whole wall, its openings stay attached', () => {
    const s = translateShape(scene, 'w1', { x: 1, y: 2 });
    expect(env<Wall>(s, 'w1').points[0]).toEqual({ x: 1, y: 2 });
    expect(env<Opening>(s, 'd1')).toBe(env<Opening>(scene, 'd1'));
  });

  it('moves the shared corner of a closed outline together', () => {
    const pts = env<Wall>(setShapePoint(scene, 'w1', 0, { x: -1, y: -1 }), 'w1').points;
    expect(pts[0]).toEqual({ x: -1, y: -1 });
    expect(pts.at(-1)).toEqual({ x: -1, y: -1 });
    expect(env<Wall>(setShapePoint(scene, 'w1', 2, { x: 9, y: 7 }), 'w1').points[2]).toEqual({ x: 9, y: 7 });
  });

  it('edits fields', () => {
    expect(env<Wall>(updateEnv(scene, 'w1', { type: 'glass' }), 'w1').type).toBe('glass');
  });
});

describe('openings', () => {
  it('adds a door in the widest free gap, never on top of another opening', () => {
    // The empty bottom wall (segment 2, 8 m) beats what is left of the top wall next to door d1 (6.5 m).
    const s1 = addOpening(scene, 'd2', 'w1', 'door');
    const o = env<Opening>(s1, 'd2');
    expect(o).toMatchObject({ segment: 2, width: 0.9, hinge: 'left', swing: 'in', state: 'closed' });
    expect(o.offset).toBeCloseTo((8 - 0.9) / 2);
    // Keep adding: every new one lands in a free gap, never overlapping.
    const s2 = addOpening(addOpening(s1, 'd3', 'w1', 'door'), 'd4', 'w1', 'door');
    const ops = s2.environment.filter((e): e is Opening => e.kind === 'door' || e.kind === 'window');
    for (const a of ops) for (const b of ops) {
      if (a !== b && a.segment === b.segment) expect(a.offset + a.width <= b.offset || b.offset + b.width <= a.offset).toBe(true);
    }
    expect(addOpening(scene, 'd5', 'missing', 'door')).toBe(scene);
  });

  it('slides along the wall and onto another segment, clamped to the segment', () => {
    let s = slideOpening(scene, 'd1', { x: 4, y: 0.3 });
    expect(env<Opening>(s, 'd1')).toMatchObject({ segment: 0 });
    expect(env<Opening>(s, 'd1').offset).toBeCloseTo(4 - 0.45);
    s = slideOpening(scene, 'd1', { x: 8.2, y: 5.9 }); // near the bottom of the right wall
    expect(env<Opening>(s, 'd1').segment).toBe(1);
    expect(env<Opening>(s, 'd1').offset).toBeCloseTo(6 - 0.9);
  });
});

describe('drawing helpers', () => {
  it('snaps and constrains', () => {
    expect(snapPoint({ x: 1.04, y: 2.96 }, 0.1)).toEqual({ x: 1, y: 3 });
    const q = constrainAngle({ x: 0, y: 0 }, { x: 2, y: 0.1 }, Math.PI / 12);
    expect(q.y).toBeCloseTo(0);
    expect(q.x).toBeCloseTo(Math.hypot(2, 0.1));
  });
});

describe('wall vertices', () => {
  // w1: closed 8 × 6 room. d1 on segment 0 at 0.6 m, win1 on segment 1 at 1.4 m.
  const wall = (s: Scene) => s.environment.find((e) => e.id === 'w1') as Wall;
  const opening = (s: Scene, id: string) => s.environment.find((e) => e.id === id) as Opening;

  it('inserts a point and moves openings past it to the second half', () => {
    const s = insertShapePoint(scene, 'w1', 1, { x: 8, y: 1 }); // splits the right wall 1 m down
    expect(wall(s).points).toHaveLength(6);
    expect(wall(s).points[2]).toEqual({ x: 8, y: 1 });
    expect(opening(s, 'win1').segment).toBe(2);
    expect(opening(s, 'win1').offset).toBeCloseTo(0.4);
    expect(opening(s, 'd1')).toBe(opening(scene, 'd1'));
  });

  it('removes a point and merges its segments, openings keep their place', () => {
    const split = insertShapePoint(scene, 'w1', 1, { x: 8, y: 1 });
    const s = removeShapePoint(split, 'w1', 2);
    expect(wall(s).points).toEqual(wall(scene).points);
    expect(opening(s, 'win1').segment).toBe(1);
    expect(opening(s, 'win1').offset).toBeCloseTo(1.4);
  });

  it('removes the closing corner of an outline', () => {
    const s = removeShapePoint(scene, 'w1', 0); // corner (0,0): the room becomes a triangle
    expect(wall(s).points).toEqual([{ x: 8, y: 0 }, { x: 8, y: 6 }, { x: 0, y: 6 }, { x: 8, y: 0 }]);
    expect(opening(s, 'd1')).toMatchObject({ segment: 2, offset: 6 + 0.6 }); // left wall (6 m) + its old offset
    expect(opening(s, 'win1')).toMatchObject({ segment: 0, offset: 1.4 });
    expect(removeShapePoint(s, 'w1', 1)).toBe(s); // a triangle is the smallest outline
  });

  it('drops openings on the end segment of an open wall', () => {
    let s = addWall(scene, 'w2', 'l0', [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }]);
    s = addOpening(s, 'd9', 'w2', 'door');
    const seg = opening(s, 'd9').segment;
    s = removeShapePoint(s, 'w2', seg === 0 ? 0 : 2);
    expect(s.environment.some((e) => e.id === 'd9')).toBe(false);
    expect(wall(s).points).toHaveLength(5); // w1 untouched
  });
});

describe('opening ends', () => {
  const o = (s: Scene) => s.environment.find((e) => e.id === 'd1') as Opening; // segment 0 (top wall), 0.6 → 1.5
  it('moves one end, the other stays; never narrower than 0.3 m', () => {
    expect(o(resizeOpening(scene, 'd1', 1, { x: 2, y: 0.4 }))).toMatchObject({ offset: 0.6, width: 1.4 });
    const s = resizeOpening(scene, 'd1', 0, { x: 0.2, y: 0 });
    expect(o(s).offset).toBeCloseTo(0.2);
    expect(o(s).width).toBeCloseTo(1.3);
    expect(o(resizeOpening(scene, 'd1', 0, { x: 5, y: 0 })).width).toBeCloseTo(0.3);
  });
});

describe('continue an open wall', () => {
  const open = addOpening(addWall(scene, 'w9', 'l0', [{ x: 10, y: 0 }, { x: 12, y: 0 }]), 'o9', 'w9', 'door');
  it('finds an open end near the click, not a closed room', () => {
    expect(openEndNear(open, 'l0', { x: 12.1, y: 0 }, 0.25)).toMatchObject({ id: 'w9', atStart: false });
    expect(openEndNear(open, 'l0', { x: 10, y: 0.1 }, 0.25)).toMatchObject({ id: 'w9', atStart: true });
    expect(openEndNear(open, 'l0', { x: 0, y: 0 }, 0.25)).toBeNull(); // w1 corner: closed
  });
  it('appends at the end; prepends at the start and shifts openings', () => {
    const w = (s: Scene) => s.environment.find((e) => e.id === 'w9') as Wall;
    expect(w(extendShape(open, 'w9', false, [{ x: 12, y: 2 }])).points.at(-1)).toEqual({ x: 12, y: 2 });
    const s = extendShape(open, 'w9', true, [{ x: 10, y: 2 }, { x: 8, y: 2 }]);
    expect(w(s).points).toEqual([{ x: 8, y: 2 }, { x: 10, y: 2 }, { x: 10, y: 0 }, { x: 12, y: 0 }]);
    expect((s.environment.find((e) => e.id === 'o9') as Opening).segment).toBe(2);
  });
});

describe('plan notes', () => {
  it('sits on the plan at a point, with its text, and moves like any placed object', () => {
    const s = addNote(scene, 'n1', { x: 2, y: 1 }, 'l0');
    expect(s.environment.at(-1)).toEqual({ kind: 'note', id: 'n1', levelId: 'l0', transform: { pos: { x: 2, y: 1 }, rot: 0, levelId: 'l0' }, text: 'Note' });
    expect(findTransform(setTransform(s, 'n1', { pos: { x: 3, y: 1 } }), 'n1')?.pos).toEqual({ x: 3, y: 1 });
    expect(updateEnv(s, 'n1', { text: 'Hide the cable' }).environment.at(-1)).toMatchObject({ text: 'Hide the cable' });
  });
});

describe('stairs, ramps, ladders', () => {
  const two = { ...scene, levels: [...scene.levels, { id: 'l1', name: 'Upstairs', elevation: 2.88 }] };
  const last = (s: Scene) => s.environment.at(-1)!;
  it('leads to the next level up with steps and length from the rise', () => {
    expect(last(addFlight(two, 'st1', 'stairs', { x: 1, y: 1 }, 'l0'))).toMatchObject({ kind: 'stairs', toLevelId: 'l1', steps: 16, length: 4.2, width: 1 });
    expect(last(addFlight(two, 'r1', 'ramp', { x: 1, y: 1 }, 'l0'))).toMatchObject({ kind: 'ramp', length: 34.6 });
    expect(last(addFlight(two, 'la1', 'ladder', { x: 1, y: 1 }, 'l1'))).toMatchObject({ kind: 'ladder', toLevelId: 'l1' }); // top level: none above
  });
});

describe('corner from the context menu', () => {
  it('adds a corner on the nearest segment, not on top of an existing one', () => {
    const s = insertPointAt(scene, 'w1', { x: 4, y: 0.1 });
    expect(env<Wall>(s, 'w1').points[1]).toEqual({ x: 4, y: 0 });
    expect(insertPointAt(scene, 'w1', { x: 8, y: 0.05 })).toBe(scene);
  });

  it('level edge: an open line edited like a contour, ticks on the lower side', () => {
    const s = addLevelEdge(scene, 'e1', 'l0', [{ x: 0, y: 0 }, { x: 1, y: 0 }]);
    expect(env<LevelEdge>(s, 'e1')).toMatchObject({ kind: 'levelEdge', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }] });
    const moved = translateShape(insertPointAt(s, 'e1', { x: 0.5, y: 0.1 }), 'e1', { x: 0, y: 1 });
    expect(env<LevelEdge>(moved, 'e1').points).toEqual([{ x: 0, y: 1 }, { x: 0.5, y: 1 }, { x: 1, y: 1 }]);
    expect(openEndNear(s, 'l0', { x: 1.02, y: 0 }, 0.1)).toMatchObject({ id: 'e1', atStart: false });

    // Drawn along +x (y down): ticks hang to the right of the direction = +y; flip turns them to -y.
    const ticks = edgeTicks([{ x: 0, y: 0 }, { x: 1, y: 0 }], false, 0.25, 0.1);
    expect(ticks).toHaveLength(4);
    expect(ticks[0]).toEqual({ a: { x: 0.125, y: 0 }, b: { x: 0.125, y: 0.1 } });
    expect(edgeTicks([{ x: 0, y: 0 }, { x: 1, y: 0 }], true, 0.25, 0.1)[0]!.b.y).toBeCloseTo(-0.1);
    expect(edgeTicks([{ x: 0, y: 0 }, { x: 0.1, y: 0 }], false, 0.25, 0.1)).toHaveLength(1); // a short segment still shows one
  });
});
