import { describe, expect, it } from 'vitest';
import { addProp, attachProp, detachProp, propTransform, setPropState, stateAt, updateProp, lockDressing, propFromLibrary } from './props';
import { addFocusMark, addMarkAtFocus, cameraDof, feetInches, formatFocus, focusDistanceOf, focusPullAt, markDistance, marksFromPath, moveFocusMark, removeFocusMark, subjectSoft, updateFocusMark } from './focus';
import { setTransform } from './scene';
import { updateCamera } from './camera';
import type { Camera, Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;
const prop = (s: Scene, id: string) => s.props.find((p) => p.id === id)!;
const cam = (s: Scene, id: string) => s.cameras.find((c) => c.id === id) as Camera;

describe('props', () => {
  it('adds hero props and set dressing with their own numbering', () => {
    let s = addProp(scene, 'p3', { x: 1, y: 1 }, 'l0', true);
    s = addProp(s, 'p4', { x: 2, y: 1 }, 'l0', false);
    expect(prop(s, 'p3')).toMatchObject({ name: 'Prop 3', hero: true, transform: { pos: { x: 1, y: 1 } } });
    expect(prop(s, 'p4').name).toBe('Dressing 1');
    expect(updateProp(s, 'p4', { hero: true, quantity: 4 }).props.at(-1)).toMatchObject({ hero: true, quantity: 4 });
  });

  it('a held prop follows its actor (right hand = actor right side)', () => {
    const t = propTransform(scene, prop(scene, 'p1'))!; // jonas at (4.9, 3) facing -x
    expect(t.pos.x).toBeCloseTo(4.85);
    expect(t.pos.y).toBeCloseTo(2.78); // facing -x, the right hand is towards -y
    const moved = setTransform(scene, 'jonas', { pos: { x: 6, y: 3 } });
    expect(propTransform(moved, prop(moved, 'p1'))!.pos.x).toBeCloseTo(5.95);
  });

  it('attaches and detaches without leaving stale fields', () => {
    const held = attachProp(scene, 'p2', 'mara', 'handL');
    expect('transform' in prop(held, 'p2')).toBe(false);
    expect(prop(held, 'p2').attachedTo).toEqual({ actorId: 'mara', slot: 'handL' });
    const dropped = detachProp(held, 'p2');
    expect('attachedTo' in prop(dropped, 'p2')).toBe(false);
    expect(prop(dropped, 'p2').transform!.pos.y).toBeCloseTo(2.78); // mara faces +x, left hand = -y
  });

  it('continuity state carries forward until the next change', () => {
    const p1 = prop(scene, 'p1');
    expect(stateAt(scene, p1, 'b1')).toBe('full');
    expect(stateAt(scene, p1, 'b3')).toBe('full');
    expect(stateAt(scene, p1, 'b4')).toBe('empty');
    const s = setPropState(scene, 'p1', 'b4', '');
    expect(prop(s, 'p1').states).toEqual({ b1: 'full' });
    expect('states' in prop(setPropState(s, 'p1', 'b1', ''), 'p1')).toBe(false);
  });
});

describe('focus and DOF', () => {
  it('focus follows the aim unless set by hand', () => {
    expect(focusDistanceOf(scene, cam(scene, 'cC'))).toBeCloseTo(2.74, 2); // cC (2.2, 3.45) → jonas (4.9, 3)
    expect(focusDistanceOf(scene, cam(scene, 'cB'))).toBe(2.74);
  });

  it('DOF band brackets the focus distance', () => {
    const dof = cameraDof(scene, cam(scene, 'cB'))!; // 50 mm T2 at 2.74 m, ALEXA 35
    expect(dof.near).toBeLessThan(2.74);
    expect(dof.far).toBeGreaterThan(2.74);
    expect(dof.total).toBeGreaterThan(0.1);
    expect(dof.total).toBeLessThan(0.6);
  });

  it('warns when the subject leaves the sharp zone', () => {
    expect(subjectSoft(scene, cam(scene, 'cB'))).toBe(false);
    const s = updateCamera(scene, 'cB', { focusDistance: 1.5 });
    expect(subjectSoft(s, cam(s, 'cB'))).toBe(true);
    expect(subjectSoft(scene, cam(scene, 'cC'))).toBe(false); // auto focus never warns
  });

  it('auto focus measures lens to eyes in 3D', () => {
    const high = updateCamera(scene, 'cC', { height: 3.6 }); // cC looks at Jonas (eyes 1.6 m)
    const plan = Math.hypot(4.9 - 2.2, 3 - 3.45);
    expect(focusDistanceOf(high, cam(high, 'cC'))).toBeCloseTo(Math.hypot(plan, 2));
  });

  it('adds, moves, edits and removes marks with live distance', () => {
    let s = addFocusMark(scene, 'cC', { x: 5.2, y: 3.45 }, 'b2');
    const m = cam(s, 'cC').focusMarks![0]!;
    expect(m).toMatchObject({ id: 'm1', beatId: 'b2' });
    expect(m.distance).toBeCloseTo(Math.hypot(3, 1.55 - 1.6)); // lens 1.55 m to eyes 1.6 m
    s = moveFocusMark(s, 'cC', 'm1', { x: 4.2, y: 3.45 });
    expect(cam(s, 'cC').focusMarks![0]!.distance).toBeCloseTo(2);
    s = updateFocusMark(s, 'cC', 'm1', { note: 'table' });
    expect(cam(s, 'cC').focusMarks![0]).toMatchObject({ note: 'table', beatId: 'b2' });
    const moved = setTransform(s, 'cC', { pos: { x: 1.2, y: 3.45 } });
    expect(markDistance(cam(moved, 'cC'), cam(moved, 'cC').focusMarks![0]!)).toBeCloseTo(3);
    expect('focusMarks' in cam(removeFocusMark(s, 'cC', 'm1'), 'cC')).toBe(false);
  });

  it('marks at focus and from the aimed actor path', () => {
    const s = addMarkAtFocus(scene, 'cB');
    expect(cam(s, 'cB').focusMarks![0]!.distance).toBeCloseTo(2.74);
    let p = updateCamera(scene, 'cB', { target: { kind: 'actor', id: 'mara' } });
    p = marksFromPath(p, 'cB');
    expect(cam(p, 'cB').focusMarks!.map((m) => m.beatId)).toEqual(['b1', 'b2']);
    expect(marksFromPath(p, 'cB')).toEqual(p); // no duplicates
  });

  it('locks all set dressing at once, hero props stay movable', () => {
    const s = { ...scene, props: [...scene.props, { id: 'p9', name: 'Vase', hero: false, transform: { pos: { x: 1, y: 1 }, rot: 0, levelId: 'l0' } }] };
    const locked = lockDressing(s, true);
    expect(locked.props.find((p) => p.id === 'p9')!.locked).toBe(true);
    expect(locked.props.find((p) => p.id === 'p1')!.locked).toBeUndefined();
    expect(lockDressing(locked, false).props.find((p) => p.id === 'p9')).not.toHaveProperty('locked');
  });
});

describe('focus units', () => {
  it('shows feet and whole inches, metres stay the data', () => {
    expect(feetInches(2.74)).toBe(`9' 0"`);
    expect(feetInches(1)).toBe(`3' 3"`);
    expect(feetInches(0.3048 * 11.95)).toBe(`11' 11"`);
    expect(formatFocus(2.744, false)).toBe('2.74 m');
    expect(formatFocus(2.744, true)).toBe(`9' 0"`);
  });
});

describe('prop library', () => {
  it('fills category and footprint; renames only an automatic name', () => {
    const item = { label: 'Pistol', category: 'Weapon', size: { w: 0.2, d: 0.14 } };
    const s = addProp(scene, 'p9', { x: 1, y: 1 }, 'l0', true);
    expect(propFromLibrary(s, 'p9', item).props.at(-1)).toMatchObject({ name: 'Pistol', category: 'Weapon', size: { w: 0.2, d: 0.14 } });
    const named = updateProp(s, 'p9', { name: 'Glock' });
    expect(propFromLibrary(named, 'p9', item).props.at(-1)!.name).toBe('Glock');
  });
});

describe('hand-overs per beat', () => {
  it('holder follows the latest hand-over; put down returns to the floor', async () => {
    const { holderAt, setHolderInBeat } = await import('./props');
    const { deleteObject } = await import('./scene');
    const { deleteBeat } = await import('./beats');
    let s = addProp(scene, 'p9', { x: 1, y: 1 }, 'l0', true);
    s = setHolderInBeat(s, 'p9', 'b2', { actorId: 'mara', slot: 'handR' });
    s = setHolderInBeat(s, 'p9', 'b4', null);
    const p = () => s.props.find((x) => x.id === 'p9')!;
    expect(holderAt(s, p(), 'b1')).toBeNull();
    expect(holderAt(s, p(), 'b3')).toEqual({ actorId: 'mara', slot: 'handR' });
    expect(propTransform(s, p(), 'b3')!.pos.x).not.toBe(1); // in Mara's hand
    expect(propTransform(s, p(), 'b4')!.pos).toEqual({ x: 1, y: 1 });
    const gone = deleteObject(s, 'mara');
    expect(holderAt(gone, gone.props.find((x) => x.id === 'p9')!, 'b3')).toBeNull();
    expect(deleteBeat(s, 'b2').props.find((x) => x.id === 'p9')!.holders).toEqual({ b4: null });
    expect(setHolderInBeat(setHolderInBeat(s, 'p9', 'b2', undefined), 'p9', 'b4', undefined).props.at(-1)!.holders).toBeUndefined();
  });
});

describe('drop a prop on an actor', () => {
  it('holds it from the start in the first beat, hands it over later', async () => {
    const { giveProp, holderAt } = await import('./props');
    const s = addProp(scene, 'p9', { x: 1, y: 1 }, 'l0', true);
    const p = (x: Scene) => x.props.find((q) => q.id === 'p9')!;
    expect(p(giveProp(s, 'p9', 'mara', 'b1')).attachedTo).toEqual({ actorId: 'mara', slot: 'handR' });
    const later = giveProp(s, 'p9', 'jonas', 'b3');
    expect(holderAt(later, p(later), 'b2')).toBeNull();
    expect(holderAt(later, p(later), 'b3')?.actorId).toBe('jonas');
  });
});

describe('focus pull per beat', () => {
  it('holds the previous mark and pulls to the next during the beat before it', () => {
    let s = addFocusMark(scene, 'cC', { x: 4.2, y: 3.45 }, 'b2'); // ~2 m
    s = addFocusMark(s, 'cC', { x: 6.2, y: 3.45 }, 'b4'); // ~4 m
    const c = cam(s, 'cC');
    const [m2, m4] = c.focusMarks!.map((m) => markDistance(c, m));
    expect(focusPullAt(s, c, 0)).toBeCloseTo(m2!); // before the first mark: on it
    expect(focusPullAt(s, c, 1.5)).toBeCloseTo(m2!); // B2 → B3: still on the B2 mark
    expect(focusPullAt(s, c, 2.5)).toBeCloseTo((m2! + m4!) / 2); // B3 → B4: halfway through the pull
    expect(focusPullAt(s, c, 3)).toBeCloseTo(m4!);
    expect(focusPullAt(scene, cam(scene, 'cC'), 1)).toBe(focusDistanceOf(scene, cam(scene, 'cC'))); // no beat marks
  });
});
