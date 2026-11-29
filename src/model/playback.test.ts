import { describe, expect, it } from 'vitest';
import { bendPathAt, straightenPathAt, takeSamples, turnCameraInBeat, actorPoseAt, facePartnerInBeat, moveManyInBeat, ghostsAt, momentSpot, poseAt, poseAtBeat, setTransformInBeat, keyedBeats, moversByBeat } from './playback';
import { setLightCue } from './lights';
import { removePathKey, setPathBend, setPathKey } from './actors';
import { addCamera, updateCamera } from './camera';
import { applyCoverage } from './groups';
import { edgeGuides, placeEdge, updateEdge } from './game';
import { propTransform } from './props';
import { cameraRot } from './camera';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;
const mara = scene.actors.find((a) => a.id === 'mara')!;

describe('beat playback', () => {
  it('stands on the beat keys, carries the last key forward, eases in between', () => {
    expect(actorPoseAt(scene, mara, 0).pos).toEqual({ x: 0.9, y: 0.6 });
    expect(actorPoseAt(scene, mara, 1).pos).toEqual({ x: 3.1, y: 3 });
    expect(actorPoseAt(scene, mara, 3).pos).toEqual({ x: 3.1, y: 3 });
    const mid = actorPoseAt(scene, mara, 0.5);
    expect(mid.pos.x).toBeCloseTo(2, 5);
    expect(mid.rot).toBeCloseTo(Math.atan2(2.4, 2.2), 5); // walking towards the B2 key
    expect(actorPoseAt(scene, mara, 99).pos).toEqual({ x: 3.1, y: 3 });
  });

  it('poses the scene without changing it; held props and aimed cameras follow', () => {
    const posed = poseAt(scene, 0);
    expect(posed.actors.find((a) => a.id === 'mara')!.transform.pos).toEqual({ x: 0.9, y: 0.6 });
    expect(scene.actors.find((a) => a.id === 'mara')!.transform.pos).toEqual({ x: 3.1, y: 3 });
    expect(posed.actors.find((a) => a.id === 'jonas')).toBe(scene.actors.find((a) => a.id === 'jonas'));
    const cB = scene.cameras.find((c) => c.id === 'cB')!; // aimed at Mara
    expect(cameraRot(posed, cB)).not.toBeCloseTo(cameraRot(scene, cB), 2);
    const mug = scene.props.find((p) => p.id === 'p1')!; // held by Jonas, who does not move
    expect(propTransform(posed, mug)).toEqual(propTransform(scene, mug));
  });
});

describe('face partner in a beat', () => {
  it('turns the actor where they stand in the picked beat and keys it there', () => {
    const b2 = [...scene.beats].sort((a, b) => a.index - b.index)[1]!.id;
    const posed = poseAtBeat(scene, b2);
    const m = posed.actors.find((a) => a.id === 'mara')!.transform.pos;
    const j = posed.actors.find((a) => a.id === 'jonas')!.transform.pos;
    const out = poseAtBeat(facePartnerInBeat(scene, 'mara', b2), b2).actors.find((a) => a.id === 'mara')!;
    expect(out.transform.pos).toEqual(m);
    expect(out.transform.rot).toBeCloseTo(Math.atan2(j.y - m.y, j.x - m.x), 5);
  });
});

describe('new QTE / Choice marker spot', () => {
  it('goes just below the player character at that time, else the fallback', () => {
    const centre = { x: 5, y: 5 };
    expect(momentSpot(scene, 0, centre)).toEqual(centre); // no player set
    const played = { ...scene, game: { ...scene.game!, playerActorId: 'mara' } };
    expect(momentSpot(played, 0, centre)).toEqual({ x: 0.9, y: 0.6 + 0.8 });
    expect(momentSpot(played, 1, centre)).toEqual({ x: 3.1, y: 3 + 0.8 });
  });
});

describe('entry / exit guides', () => {
  it('leads in along the entry facing and curves to the player start; leads out of the exit', () => {
    let s = placeEdge(scene, 'entry', { x: 0, y: 0 }, 'l0');
    s = updateEdge(s, 'exit', { pos: { x: 8, y: 3 }, rot: 0 });
    const g = edgeGuides(s, { x: 3, y: 0 }, { x: 5, y: 3 });
    expect(g.entry!.lead).toEqual([{ x: -1.2, y: 0 }, { x: 0, y: 0 }]);
    const round = (o: object) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 + 0 : v)));
    expect(round(g.entry!.curve!)).toEqual({ from: { x: 0, y: 0 }, c1: { x: 1, y: 0 }, c2: { x: 2, y: 0 }, to: { x: 3, y: 0 } });
    expect(g.exit!.lead).toEqual([{ x: 8, y: 3 }, { x: 9.2, y: 3 }]);
    expect(g.exit!.curve!.to).toEqual({ x: 8, y: 3 });
    expect(edgeGuides(s).entry!.curve).toBeUndefined();
    expect(edgeGuides(scene)).toEqual({});
  });
});

describe('editing at a beat (auto-key)', () => {
  const pos = (s: Scene, id: string, beat: string | null) => poseAtBeat(s, beat).actors.find((a) => a.id === id)!.transform.pos;

  it('shows the scene as it stands at the picked beat', () => {
    expect(pos(scene, 'mara', 'b1')).toEqual({ x: 0.9, y: 0.6 });
    expect(pos(scene, 'mara', null)).toEqual({ x: 3.1, y: 3 });
    expect(poseAtBeat(scene, null)).toBe(scene);
  });

  it('a drag on a later beat keys it; earlier beats keep their places', () => {
    const s = setTransformInBeat(scene, 'jonas', { pos: { x: 1, y: 1 } }, 'b3');
    expect(s.actors.find((a) => a.id === 'jonas')!.path).toEqual([{ beatId: 'b3', pos: { x: 1, y: 1 } }]);
    expect(pos(s, 'jonas', 'b2')).toEqual({ x: 4.9, y: 3 });
    expect(pos(s, 'jonas', 'b4')).toEqual({ x: 1, y: 1 });
  });

  it('the first beat without its own key moves the placed position; with a key it edits the key', () => {
    const s = setTransformInBeat(scene, 'jonas', { pos: { x: 2, y: 2 } }, 'b1');
    expect(s.actors.find((a) => a.id === 'jonas')).toMatchObject({ transform: { pos: { x: 2, y: 2 } } });
    expect(s.actors.find((a) => a.id === 'jonas')!.path).toBeUndefined();
    const m = setTransformInBeat(scene, 'mara', { pos: { x: 0.5, y: 0.5 } }, 'b1');
    expect(m.actors.find((a) => a.id === 'mara')!.transform.pos).toEqual({ x: 3.1, y: 3 });
    expect(pos(m, 'mara', 'b1')).toEqual({ x: 0.5, y: 0.5 });
  });

  it('turning keys the facing at the posed place', () => {
    const s = setTransformInBeat(scene, 'mara', { rot: 1 }, 'b3');
    expect(s.actors.find((a) => a.id === 'mara')!.path!.at(-1)).toEqual({ beatId: 'b3', pos: { x: 3.1, y: 3 }, rot: 1 });
  });

  it('cameras are keyed like actors: moving one in a later beat makes it travel there', () => {
    const before = scene.cameras.find((c) => c.id === 'cC')!.transform.pos;
    const moved = setTransformInBeat(scene, 'cC', { pos: { x: 6, y: 6 } }, 'b3');
    const cam = moved.cameras.find((c) => c.id === 'cC')!;
    expect(cam.transform.pos).toEqual(before); // earlier beats keep it where it was placed
    expect(cam.move!.path!.map((k) => [k.beatId, k.pos])).toEqual([['b3', { x: 6, y: 6 }]]);
    expect(poseAtBeat(moved, 'b3').cameras.find((c) => c.id === 'cC')!.transform.pos).toEqual({ x: 6, y: 6 });
    // Halfway from B2 to B3 it is between the two places (a dolly, not a cut).
    const mid = poseAt(moved, 1.5).cameras.find((c) => c.id === 'cC')!.transform.pos;
    expect(mid.x).toBeCloseTo((before.x + 6) / 2);
    // In the first beat without a key, the placed camera moves.
    expect(setTransformInBeat(scene, 'cC', { pos: { x: 6, y: 6 } }, 'b1').cameras.find((c) => c.id === 'cC')!.transform.pos).toEqual({ x: 6, y: 6 });
  });

  it('turning a camera in a beat frees it and keys the pan; it eases between keys', () => {
    const s = turnCameraInBeat(scene, 'cC', 1, 'b3');
    const cam = s.cameras.find((c) => c.id === 'cC')!;
    expect(cam.target.kind).toBe('none');
    expect(cam.move!.path!.find((k) => k.beatId === 'b3')!.rot).toBe(1);
    expect(poseAtBeat(s, 'b3').cameras.find((c) => c.id === 'cC')!.transform.rot).toBe(1);
    const start = poseAtBeat(s, 'b2').cameras.find((c) => c.id === 'cC')!.transform.rot;
    const mid = poseAt(s, 1.5).cameras.find((c) => c.id === 'cC')!.transform.rot;
    expect(mid).toBeCloseTo((start + 1) / 2, 1);
    // No beat picked: a plain turn, nothing keyed.
    expect(turnCameraInBeat(scene, 'cC', 1, null).cameras.find((c) => c.id === 'cC')!.move?.path).toBeUndefined();
  });

  it('a group drag keys the movers (lights too) and moves the rest as placed', () => {
    const light = scene.lights[0]!;
    const wall = scene.environment.find((e) => e.kind === 'object') ?? scene.environment[0]!;
    const s = moveManyInBeat(scene, ['jonas', light.id, wall.id], { x: 1, y: 0 }, 'b3');
    expect(pos(s, 'jonas', 'b3')).toEqual({ x: 5.9, y: 3 });
    expect(pos(s, 'jonas', 'b2')).toEqual({ x: 4.9, y: 3 });
    expect(s.lights[0]!.transform.pos).toEqual(light.transform.pos);
    expect(s.lights[0]!.path!.map((k) => k.beatId)).toEqual(['b3']);
    expect(s.environment.find((e) => e.id === wall.id)).not.toEqual(wall);
  });
});

describe('ghosts', () => {
  it('ghosts the beat before and after for whatever moves, nothing for those standing still', () => {
    const g = ghostsAt(scene, 'b2');
    expect(g.map((x) => [x.id, x.when, x.beat])).toEqual([['mara', 'prev', 1]]); // walks in from B1, then stays
    expect(g[0]).toMatchObject({ pos: { x: 0.9, y: 0.6 }, now: { x: 3.1, y: 3 }, kind: 'actor' });
    expect(ghostsAt(scene, 'b1').map((x) => [x.id, x.when, x.beat])).toEqual([['mara', 'next', 2]]);
    expect(ghostsAt(scene, 'b3')).toEqual([]);
    expect(ghostsAt(scene, null)).toEqual([]);
  });

  it('includes cameras that travel and turns on the spot', () => {
    let s = setPathKey(scene, 'cB', 'b3', { x: 2, y: 5 });
    s = setTransformInBeat(s, 'jonas', { rot: 0 }, 'b3');
    const g = ghostsAt(s, 'b2');
    expect(g.filter((x) => x.when === 'next').map((x) => [x.id, x.kind])).toEqual([
      ['jonas', 'actor'],
      ['cB', 'camera'],
    ]);
  });
});

describe('follow cameras (walk-and-talk)', () => {
  const camAt = (s: Scene, beat: string | null) => poseAtBeat(s, beat).cameras.find((c) => c.id === 'cF')!.transform.pos;
  const follow = updateCamera(addCamera(scene, 'cF', { x: 0.9, y: 2.6 }, 'l0', { kind: 'actor', id: 'mara' }), 'cF', { move: { type: 'follow' } });

  it('holds its place in the first beat and keeps that offset as the actor walks', () => {
    expect(camAt(follow, null)).toEqual({ x: 0.9, y: 2.6 });
    expect(camAt(follow, 'b1')).toEqual({ x: 0.9, y: 2.6 });
    const b2 = camAt(follow, 'b2'); // Mara walks (0.9, 0.6) → (3.1, 3): +2.2, +2.4
    expect(b2.x).toBeCloseTo(3.1);
    expect(b2.y).toBeCloseTo(5);
  });

  it('dragged in a later beat, it shows where it was dropped (not keyed)', () => {
    const s = setTransformInBeat(follow, 'cF', { pos: { x: 4, y: 5 } }, 'b2');
    expect(camAt(s, 'b2').x).toBeCloseTo(4);
    expect(camAt(s, 'b2').y).toBeCloseTo(5);
    expect(s.cameras.find((c) => c.id === 'cF')!.move).toEqual({ type: 'follow' });
    expect(camAt(s, 'b1').x).toBeCloseTo(1.8);
  });

  it('frame "walk": the offset turns with the subject, so a leading camera stays in front round a corner', () => {
    // Mara faces +x at (0, 0) in B1, then stands at (2, 0) facing +y in B2. The camera starts 1 m in front of her.
    const s0 = setPathKey(setPathKey(scene, 'mara', 'b1', { x: 0, y: 0 }, 0), 'mara', 'b2', { x: 2, y: 0 }, Math.PI / 2);
    const cam = (frame?: 'walk') => updateCamera(addCamera(s0, 'cF', { x: 1, y: 0 }, 'l0', { kind: 'actor', id: 'mara' }), 'cF', { move: { type: 'follow', ...(frame ? { frame } : {}) } });
    expect(camAt(cam(), 'b2').x).toBeCloseTo(3); // plan space: same offset, now beside her
    expect(camAt(cam(), 'b2').y).toBeCloseTo(0);
    expect(camAt(cam('walk'), 'b2').x).toBeCloseTo(2); // walking frame: still in front
    expect(camAt(cam('walk'), 'b2').y).toBeCloseTo(1);
    // Dropped in B2, it shows there; B1 gets the matching offset back.
    const dropped = setTransformInBeat(cam('walk'), 'cF', { pos: { x: 2, y: 2 } }, 'b2');
    expect(camAt(dropped, 'b2').x).toBeCloseTo(2);
    expect(camAt(dropped, 'b2').y).toBeCloseTo(2);
    expect(camAt(dropped, 'b1').x).toBeCloseTo(2);
    expect(camAt(dropped, 'b1').y).toBeCloseTo(0);
  });

  it('the walk-and-talk preset makes follow cameras; presets place around where actors stand in the beat', () => {
    const w = applyCoverage(scene, 'walkAndTalk', ['mara', 'jonas']);
    expect(w.cameras.slice(scene.cameras.length).map((c) => c.move?.type)).toEqual(['follow', 'follow']);
    const atB1 = applyCoverage(scene, 'walkAndTalk', ['mara', 'jonas'], 'b1').cameras.slice(scene.cameras.length); // Mara is at the door in B1
    const placed = w.cameras.slice(scene.cameras.length);
    expect(atB1.length).toBeGreaterThan(0);
    expect(atB1[0]!.transform.pos).not.toEqual(placed[0]!.transform.pos);
  });
});

describe('timeline key marks', () => {
  it('lists the beats where an actor has its own key; a camera that does not travel has none', () => {
    const s = scene;
    const walker = s.actors.find((a) => a.path?.length)!;
    expect(keyedBeats(s, walker.id)).toEqual(walker.path!.map((k) => k.beatId));
    expect(keyedBeats(s, s.cameras[0]!.id)).toEqual([]);
    expect(keyedBeats(s, 'nobody')).toEqual([]);
  });
});

describe('timeline movers', () => {
  it('lists who moves during each beat (towards the next key), lights that change, and nobody in the last beat', () => {
    const s = setLightCue(scene, 'lp1', 'b3', { intensity: 0.5 });
    const m = moversByBeat(s);
    const ids = (b: string) => m.get(b)!.map((x) => x.id);
    expect(ids('b1')).toEqual(['mara']); // walks to her B2 key during B1
    expect(ids('b2')).toEqual(['lp1']); // fades to the B3 cue
    expect(ids('b3')).toEqual([]);
    expect(ids('b4')).toEqual([]);
    expect(m.get('b1')![0]).toMatchObject({ kind: 'actor', name: 'MARA' });
  });
});

describe('bent path segments', () => {
  const bent = setPathBend(setPathKey(setPathKey(scene, 'mara', 'b1', { x: 1, y: 1 }), 'mara', 'b2', { x: 5, y: 1 }), 'mara', 'b2', 1);

  it('an actor walks along the arc, facing the way she walks', () => {
    const m = bent.actors.find((a) => a.id === 'mara')!;
    const mid = actorPoseAt(bent, m, 0.5);
    expect(mid.pos.x).toBeCloseTo(3, 6);
    expect(mid.pos.y).toBeCloseTo(0, 6); // apex: 1 m left of travel +x
    expect(mid.rot).toBeCloseTo(0, 6);
    expect(actorPoseAt(bent, m, 0.25).pos.y).toBeLessThan(0.99); // off the straight line
  });

  it('a camera glides along the arc too', () => {
    let s = setPathKey(setPathKey(scene, 'cA', 'b1', { x: 1, y: 1 }), 'cA', 'b2', { x: 5, y: 1 });
    s = setPathBend(s, 'cA', 'b2', 1);
    const c = s.cameras.find((x) => x.id === 'cA')!;
    const mid = actorPoseAt(s, { transform: c.transform, path: c.move!.path }, 0.5, false);
    expect(mid.pos.x).toBeCloseTo(3, 6);
    expect(mid.pos.y).toBeCloseTo(0, 6);
  });

  it('a bend left on the first key (its key before was removed) is ignored, as the plan shows no handle for it', () => {
    const left = removePathKey(bent, 'mara', 'b1');
    const straight = setPathBend(left, 'mara', 'b2', 0);
    const m = (s: Scene) => s.actors.find((a) => a.id === 'mara')!;
    expect(actorPoseAt(left, m(left), 0.5)).toEqual(actorPoseAt(straight, m(straight), 0.5));
  });
});

describe('bendPathAt', () => {
  const two = (id: string) => setPathKey(setPathKey(scene, id, 'b1', { x: 1, y: 1 }), id, 'b2', { x: 5, y: 1 });
  const key = (s: Scene, id: string) =>
    (s.actors.find((a) => a.id === id)?.path ?? s.cameras.find((c) => c.id === id)?.move?.path)!.find((k) => k.beatId === 'b2')!;

  it('turns a drag point into the bend of the segment arriving at the key', () => {
    const s = two('mara');
    expect(key(bendPathAt(s, 'mara', 'b2', { x: 3, y: 0 }), 'mara').bend).toBe(1);
    expect('bend' in key(bendPathAt(s, 'mara', 'b2', { x: 3, y: 1.02 }), 'mara')).toBe(false); // near the line = straight
    expect(bendPathAt(s, 'mara', 'b1', { x: 3, y: 0 })).toBe(s); // the first key has no segment
  });

  it('labels a bent camera move arc L / arc R when it had no move of its own', () => {
    const s = two('cC'); // static
    const type = (x: Scene) => x.cameras.find((c) => c.id === 'cC')!.move?.type;
    expect(type(bendPathAt(s, 'cC', 'b2', { x: 3, y: 0 }))).toBe('arc L');
    expect(type(bendPathAt(s, 'cC', 'b2', { x: 3, y: 2 }))).toBe('arc R');
  });

  it('keeps a move type the user set', () => {
    const s = bendPathAt(two('cB'), 'cB', 'b2', { x: 3, y: 0 }); // push-in
    expect(s.cameras.find((c) => c.id === 'cB')!.move?.type).toBe('push-in');
  });

  it('relabels arc L / arc R when bent the other way or straightened', () => {
    const type = (x: Scene) => x.cameras.find((c) => c.id === 'cC')!.move?.type;
    const left = bendPathAt(two('cC'), 'cC', 'b2', { x: 3, y: 0 });
    expect(type(bendPathAt(left, 'cC', 'b2', { x: 3, y: 2 }))).toBe('arc R');
    expect(type(bendPathAt(left, 'cC', 'b2', { x: 3, y: 1.02 }))).toBe('static'); // dragged back onto the line
    expect(type(straightenPathAt(left, 'cC', 'b2'))).toBe('static');
    expect('bend' in key(straightenPathAt(left, 'cC', 'b2'), 'cC')).toBe(false);
  });

  it('straightening keeps a move type the user set', () => {
    const s = straightenPathAt(bendPathAt(two('cB'), 'cB', 'b2', { x: 3, y: 0 }), 'cB', 'b2');
    expect(s.cameras.find((c) => c.id === 'cB')!.move?.type).toBe('push-in');
  });
});

describe('the whole take', () => {
  it('poses the scene through every beat; a moving camera has many spots, a still one one', () => {
    const s = updateCamera(addCamera(scene, 'cF', { x: 0.9, y: 2.6 }, 'l0', { kind: 'actor', id: 'mara' }), 'cF', { move: { type: 'follow' } });
    const take = takeSamples(s, 4);
    expect(take).toHaveLength(s.beats.length * 4 + 1);
    const spots = (id: string) => new Set(take.map((t) => JSON.stringify(t.cameras.find((c) => c.id === id)!.transform.pos)));
    expect(spots('cF').size).toBeGreaterThan(1);
    expect(spots(s.cameras[0]!.id).size).toBe(1);
    expect(takeSamples({ ...s, beats: [] })).toHaveLength(1);
  });
});
