import { describe, expect, it } from 'vitest';
import { commit, HISTORY_LIMIT, initHistory, redo, undo } from './history';
import { BlkError, parseScene, serializeScene } from './blk';
import { useSceneStore } from './sceneStore';
import type { Scene } from '../model/types';
import example from '../../examples/SC14_kitchen-night.blk?raw';
import { LOCATION_PRESETS } from '../model/defaults';
import { presetScene } from '../model/locations';
import { addActor, addExtra } from '../model/actors';
import { addCamera } from '../model/camera';
import { addProp } from '../model/props';
import { addZone, placeEdge } from '../model/game';
import { addContour, addWall } from '../model/walls';

describe('history', () => {
  it('undoes and redoes in order', () => {
    let h = initHistory(0);
    h = commit(h, 1);
    h = commit(h, 2);
    h = undo(h);
    expect(h.present).toBe(1);
    h = redo(h);
    expect(h.present).toBe(2);
  });

  it('clears redo on a new commit and ignores no-op commits', () => {
    let h = commit(commit(initHistory('a'), 'b'), 'c');
    h = undo(h);
    h = commit(h, 'x');
    expect(h.future).toEqual([]);
    expect(commit(h, h.present)).toBe(h);
  });

  it('does nothing past either end', () => {
    const h = initHistory(0);
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });

  it('caps the undo stack', () => {
    let h = initHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 10; i++) h = commit(h, i);
    expect(h.past.length).toBe(HISTORY_LIMIT);
  });
});

/** Scene with camera facings zeroed: saving refreshes an aimed camera's stored facing, nothing else may change. */
const noCamRot = (s: Scene) => ({ ...s, cameras: s.cameras.map((c) => ({ ...c, transform: { ...c.transform, rot: 0 } })) });

describe('blk', () => {
  it('loads the example scene and round-trips it', () => {
    const scene = parseScene(example);
    expect(scene.actors.map((a) => a.name)).toEqual(['MARA', 'JONAS']);
    expect(noCamRot(parseScene(serializeScene(scene)))).toEqual(noCamRot(scene));
    expect(serializeScene(parseScene(serializeScene(scene)))).toBe(serializeScene(scene)); // stable once saved
  });

  it('an old QTE button becomes its action name; the input keeps only its type', () => {
    const withGame = placeEdge(parseScene(example), 'entry', { x: 1, y: 1 }, 'l0');
    const q = (input: object) => ({ id: 'q1', beatId: 'b1', at: 0, input, windowSeconds: 1, timeScale: 1, success: {}, failure: {} });
    const old = (input: object) => JSON.stringify({ ...JSON.parse(serializeScene(withGame)), game: { ...withGame.game, qtes: [q(input)] } });
    expect(parseScene(old({ mode: 'mash', button: '□ / X' })).game!.qtes[0]!.input).toEqual({ mode: 'mash', action: '□ / X' });
    expect(parseScene(old({ mode: 'press', button: ' ' })).game!.qtes[0]!.input).toEqual({ mode: 'press' });
    expect(parseScene(old({ mode: 'hold', button: 'X', action: 'Grab' })).game!.qtes[0]!.input).toEqual({ mode: 'hold', action: 'Grab' });
  });

  it('explains what is wrong with a bad file', () => {
    expect(() => parseScene('{ nope')).toThrow(/not valid JSON/);
    expect(() => parseScene('{"schema":"blockout.project","version":1}')).toThrow(/Not a BLOCKOUT scene/);
    expect(() => parseScene('{"schema":"blockout.scene","version":2}')).toThrow(/version 2/);
    const noCams = { ...JSON.parse(example), cameras: undefined };
    expect(() => parseScene(JSON.stringify(noCams))).toThrow(/"cameras" is missing/);
    expect(() => parseScene('[]')).toThrow(BlkError);
  });

  it('names the object and field that is broken', () => {
    const broken = (edit: (d: Record<string, any>) => void) => {
      const d = JSON.parse(example);
      edit(d);
      return () => parseScene(JSON.stringify(d));
    };
    expect(broken((d) => delete d.cameras[1].lens)).toThrow('Camera cB: field "lens.focal" is missing or not a number.');
    expect(broken((d) => (d.actors[0].transform.pos.x = 'left'))).toThrow('Actor mara: field "transform.pos.x"');
    expect(broken((d) => (d.environment[0].kind = 'bridge'))).toThrow('Environment object w1: unknown kind "bridge"');
    expect(broken((d) => delete d.environment[0].points)).toThrow('Environment object w1: field "points" is missing or not a list.');
    expect(broken((d) => (d.props[0].id = 'mara'))).toThrow('Id "mara" is used twice');
    expect(broken((d) => delete d.beats[2].id)).toThrow('Beat number 3 in "beats" has no "id"');
  });

  it('accepts every scene the app itself makes', () => {
    for (const { id } of LOCATION_PRESETS) {
      const s = presetScene(id);
      expect(noCamRot(parseScene(serializeScene(s)))).toEqual(noCamRot(s));
      expect(serializeScene(parseScene(serializeScene(s)))).toBe(serializeScene(s));
    }
    let s = parseScene(example);
    s = addActor(s, 'a9', { x: 1, y: 1 }, 'l0');
    s = addExtra(s, 'x9', { x: 1, y: 2 }, 'l0');
    s = addCamera(s, 'c9', { x: 2, y: 2 }, 'l0');
    s = addProp(s, 'p9', { x: 3, y: 2 }, 'l0', true);
    s = addProp(s, 'p8', { x: 3, y: 3 }, 'l0', false);
    s = addWall(s, 'w9', 'l0', [{ x: 0, y: 0 }, { x: 1, y: 0 }]);
    s = addContour(s, 'k9', 'l0', [{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    s = addZone(placeEdge(s, 'entry', { x: 0, y: 0 }, 'l0'), 'z9', 'l0', { x: 4, y: 4 });
    expect(noCamRot(parseScene(serializeScene(s)))).toEqual(noCamRot(s));
      expect(serializeScene(parseScene(serializeScene(s)))).toBe(serializeScene(s));
  });
});

describe('scene store', () => {
  it('makes one undo step per apply', () => {
    const { apply, undo: undoStep, redo: redoStep } = useSceneStore.getState();
    const before = useSceneStore.getState().history.present;
    apply((s) => ({ ...s, name: 'Renamed' }));
    expect(useSceneStore.getState().history.present.name).toBe('Renamed');
    undoStep();
    expect(useSceneStore.getState().history.present).toBe(before);
    redoStep();
    expect(useSceneStore.getState().history.present.name).toBe('Renamed');
  });

  it('load resets history', () => {
    const scene = parseScene(example);
    useSceneStore.getState().load(scene, 'x.blk');
    const { history, fileName } = useSceneStore.getState();
    expect(history.past).toEqual([]);
    expect(history.present).toBe(scene);
    expect(fileName).toBe('x.blk');
  });
});

describe('multi-select', () => {
  it('toggles, deletes all in one undo step, and builds coverage from the picked actors', async () => {
    const { coverageKey, deleteSelected } = await import('./actions');
    const s = useSceneStore.getState();
    s.load(parseScene(example), 'SC14.blk');
    s.select('mara');
    useSceneStore.getState().toggleSelect('jonas');
    expect(useSceneStore.getState().selectedIds).toEqual(['mara', 'jonas']);
    expect(useSceneStore.getState().selectedId).toBe('jonas');
    useSceneStore.getState().toggleSelect('jonas');
    expect(useSceneStore.getState().selectedId).toBe('mara');

    useSceneStore.getState().selectMany(['mara', 'jonas']);
    const cams = useSceneStore.getState().history.present.cameras.length;
    coverageKey();
    expect(useSceneStore.getState().history.present.cameras.length).toBeGreaterThan(cams);

    useSceneStore.getState().selectMany(['cA', 'cB']);
    deleteSelected();
    const after = useSceneStore.getState().history.present.cameras.map((c) => c.id);
    expect(after).not.toContain('cA');
    expect(after).not.toContain('cB');
    useSceneStore.getState().undo();
    expect(useSceneStore.getState().history.present.cameras.map((c) => c.id)).toContain('cA');
  });
});

describe('serialize', () => {
  it('writes the live facing of an aimed camera', () => {
    const scene = parseScene(example);
    const moved = { ...scene, actors: scene.actors.map((a) => (a.id === 'mara' ? { ...a, transform: { ...a.transform, pos: { x: 5.8, y: 1 } } } : a)) };
    const cB = parseScene(serializeScene(moved)).cameras.find((c) => c.id === 'cB')!;
    expect(cB.transform.rot).toBeCloseTo(-Math.PI / 2);
  });
});

describe('copy and paste', async () => {
  const { copySelected, pasteClipboard, planPointer } = await import('./actions');
  it('pastes a copy under the pointer, else next to the original; refuses a deleted original', () => {
    const s = useSceneStore.getState();
    s.load(parseScene(example), 'x.blk');
    s.select(null);
    expect(copySelected()).toBe(false); // nothing selected
    s.select('mara');
    expect(copySelected()).toBe(true);
    planPointer.p = { x: 1, y: 1 };
    planPointer.levelId = 'l0';
    pasteClipboard();
    const st = useSceneStore.getState();
    expect(st.selectedId).toBe('a1');
    expect(st.history.present.actors.find((a) => a.id === 'a1')?.transform.pos).toEqual({ x: 1, y: 1 });
    planPointer.p = null;
    pasteClipboard();
    expect(useSceneStore.getState().history.present.actors.find((a) => a.id === 'a2')?.transform.pos).toEqual({ x: 3.6, y: 3 });
    useSceneStore.getState().apply((sc) => ({ ...sc, actors: sc.actors.filter((a) => a.id !== 'mara') }));
    pasteClipboard();
    expect(useSceneStore.getState().error).toMatch(/was deleted/);
  });
});

describe('G with cameras selected', async () => {
  const { coverageKey } = await import('./actions');
  it('builds coverage on the actors the selected cameras aim at', () => {
    const s = useSceneStore.getState();
    s.load(parseScene(example), 'x.blk');
    s.setError(null);
    s.select('cB'); // aimed at MARA
    coverageKey();
    expect(useSceneStore.getState().error).toBeNull();
    // Dialogue has Master + both OTS (14A–C): G adds the two clean singles, and G again goes on to the next preset.
    expect(useSceneStore.getState().notice).toMatch(/^G · Dialogue · 2 actors/);
    coverageKey();
    expect(useSceneStore.getState().notice).toMatch(/^G · Walk-and-talk · 2 actors/);
    const notes = useSceneStore.getState().history.present.cameras.map((c) => c.note);
    expect(new Set(notes).size).toBe(notes.length);
    s.load(parseScene(example), 'x.blk');
    s.select('cA'); // aimed at the group MARA + JONAS
    coverageKey();
    expect(useSceneStore.getState().history.present.cameras.length).toBeGreaterThan(3);
    s.select(null);
    coverageKey();
    expect(useSceneStore.getState().error).toMatch(/or a camera aimed at one/);
  });
});

describe('own sensors and rigs in a scene file', () => {
  it('round-trips them and rejects a broken one with a fix hint', () => {
    const own = { ...parseScene(example), sensors: [{ id: 'own-vv', label: 'VV', modes: [{ id: 'full', label: '36 × 24', widthMm: 36, heightMm: 24 }] }] };
    expect(parseScene(serializeScene(own)).sensors).toEqual(own.sensors);
    const broken = JSON.stringify({ ...JSON.parse(example), sensors: [{ id: 'own-vv', modes: [] }] });
    expect(() => parseScene(broken)).toThrow(/"sensors" must list sensors/);
    const badRig = JSON.stringify({ ...JSON.parse(example), rigs: [{ id: 'own-jib' }] });
    expect(() => parseScene(badRig)).toThrow(BlkError);
  });
});

describe('reload from disk', () => {
  it('takes the disk version as one undo step, so undo reaches back past it', () => {
    const a = parseScene(example);
    const b = { ...a, name: 'Changed outside' };
    const st = useSceneStore.getState();
    st.load(a, 'SC14.blk');
    st.select(a.actors[0]!.id);
    useSceneStore.getState().reload(b);
    const s = useSceneStore.getState();
    expect(s.history.present).toBe(b);
    expect(s.saved).toBe(b);
    expect(s.fileName).toBe('SC14.blk');
    expect(s.selectedId).toBe(a.actors[0]!.id); // still there on disk: stays selected
    s.undo();
    expect(useSceneStore.getState().history.present).toBe(a);
  });
});
