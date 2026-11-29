import { describe, expect, it } from 'vitest';
import { backdropFile, calibrateBackdrop, removeBackdrop, rotateBackdrop, setLevelBackdrop, upsertBackdrop } from './backdrop';
import type { Backdrop, Project, Scene } from './types';

const bd: Backdrop = { id: 'bd1', name: 'Kitchen', file: 'backdrops/kitchen.png', widthPx: 1000, heightPx: 500, metresPerPx: 0.01, x: 2, y: 3, rot: 0 };

describe('backdropFile', () => {
  it('a safe file name in backdrops/, keeping the extension', () => {
    expect(backdropFile('Ground floor (v2).PNG', [])).toBe('backdrops/Ground-floor-v2.png');
    expect(backdropFile('rzut parteru.jpeg', [])).toBe('backdrops/rzut-parteru.jpeg');
  });

  it('never the name of a file already there', () => {
    expect(backdropFile('plan.jpg', ['backdrops/plan.jpg', 'backdrops/plan-2.jpg'])).toBe('backdrops/plan-3.jpg');
  });
});

describe('calibrateBackdrop', () => {
  it('two points a known length apart set the scale; the first point stays where it is', () => {
    // The points are 1 m apart on the plan but really 5 m: the image grows 5× around the first point.
    const out = calibrateBackdrop(bd, { x: 4, y: 3 }, { x: 5, y: 3 }, 5);
    expect(out.metresPerPx).toBeCloseTo(0.05);
    expect(out.x).toBeCloseTo(4 + (2 - 4) * 5);
    expect(out.y).toBeCloseTo(3);
  });

  it('unchanged when the points coincide or the length is not above zero', () => {
    expect(calibrateBackdrop(bd, { x: 1, y: 1 }, { x: 1, y: 1 }, 5)).toBe(bd);
    expect(calibrateBackdrop(bd, { x: 1, y: 1 }, { x: 2, y: 1 }, 0)).toBe(bd);
  });
});

describe('rotateBackdrop', () => {
  it('turns the image around its centre, not its corner', () => {
    const out = rotateBackdrop(bd, Math.PI / 2);
    // 10 × 5 m image at (2, 3): centre (7, 5.5) stays; the top-left corner swings round it.
    expect(out.rot).toBeCloseTo(Math.PI / 2);
    expect(out.x).toBeCloseTo(7 + 2.5);
    expect(out.y).toBeCloseTo(5.5 - 5);
  });
});

describe('project list and level pick', () => {
  const project = { backdrops: [bd] } as unknown as Project;
  const scene = { levels: [{ id: 'l0', name: 'Ground', elevation: 0 }, { id: 'l1', name: 'Up', elevation: 3 }] } as unknown as Scene;

  it('upsert replaces by id or adds; remove takes it off the list', () => {
    expect(upsertBackdrop(project, { ...bd, name: 'K2' }).backdrops).toEqual([{ ...bd, name: 'K2' }]);
    expect(upsertBackdrop({} as Project, bd).backdrops).toEqual([bd]);
    expect(removeBackdrop(project, 'bd1').backdrops).toEqual([]);
  });

  it('a level picks a backdrop with an opacity; null clears it', () => {
    const picked = setLevelBackdrop(scene, 'l1', 'bd1');
    expect(picked.levels[1]!.backdrop).toEqual({ id: 'bd1', opacity: 0.5 });
    expect(picked.levels[0]!.backdrop).toBeUndefined();
    expect(setLevelBackdrop(picked, 'l1', 'bd1', 0.8).levels[1]!.backdrop).toEqual({ id: 'bd1', opacity: 0.8 });
    expect('backdrop' in setLevelBackdrop(picked, 'l1', null).levels[1]!).toBe(false);
  });
});
