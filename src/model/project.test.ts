import { describe, expect, it } from 'vitest';
import { firstScenePath, projectFolderName, addLevel, addOwnLensSet, addOwnRig, addOwnSensor, addSensorMode, removeOwn, removeSensorMode, renameOwnSensor, updateSensorMode, withOwnDefs, moveLevel, parsePathValue, setScenePath, newProject, projectTree, removeLevel, sceneFileName, scenePathLabel, setProjectType, setVocab, toggleShipped, quickLensesFrom, shotName, unknownTemplateKeys, updateLevel } from './project';
import { presetScene, sceneAsPreset, sceneFromPreset } from './locations';
import { LOCATION_PRESETS } from './defaults';
import { setupLabel, setupLetters } from './naming';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;
const film = newProject('p', 'Kitchen', 'film');
const withPath = (path: Scene['path'], name = 'x'): Scene => ({ ...scene, name, path });

describe('project naming', () => {
  it('names setups from the template and scene path', () => {
    expect(shotName(film, scene, 0)).toBe('A01_SQ003_SC014_A');
    expect(shotName(film, scene, 27)).toBe('A01_SQ003_SC014_AB');
    expect(setupLetters(26)).toBe('AA');
    expect(setupLabel(14, 1)).toBe('14B');
  });

  it('a camera of a multi-camera setup gets its letter: at {cam}, or at the end', () => {
    expect(shotName(film, scene, 1, 'B')).toBe('A01_SQ003_SC014_B_CamB');
    const p = { ...film, namingTemplate: '{act}_{seq}_{scene}_{cam}_{setup}' };
    expect(shotName(p, scene, 1, 'A')).toBe('A01_SQ003_SC014_CamA_B');
    expect(shotName(p, scene, 1)).toBe('A01_SQ003_SC014_B');
    expect(unknownTemplateKeys(p)).toEqual([]);
  });

  it('game template gives CIN/SH codes; missing parts drop their separators', () => {
    const game = newProject('g', 'Gra', 'game');
    const s = withPath({ act: 2, level: 3, sublevel: 1, quest: 12, cin: 10 });
    expect(shotName(game, s, 1)).toBe('A02_L03_SL01_Q12_CIN010_SH020');
    expect(shotName(game, withPath({ act: 2, cin: 10 }), 0)).toBe('A02_CIN010_SH010');
  });

  it('edits the hierarchy; template keys outside it are reported', () => {
    let p = addLevel(film, 'Dzień zdjęciowy');
    expect(p.hierarchy.at(-1)).toEqual({ key: 'dzienzdjeciowy', label: 'Dzień zdjęciowy' });
    expect(addLevel(p, 'Dzień zdjęciowy').hierarchy.at(-1)!.key).toBe('dzienzdjeciowy2');
    p = updateLevel(p, 0, { prefix: 'ACT', pad: 1 });
    expect(shotName(p, scene, 0)).toBe('ACT1_SQ003_SC014_A');
    p = moveLevel(p, 0, 1);
    expect(p.hierarchy.slice(0, 2).map((l) => l.key)).toEqual(['seq', 'act']);
    expect(moveLevel(p, 0, -1)).toBe(p);
    p = removeLevel(p, 0);
    expect(unknownTemplateKeys(p)).toEqual(['seq']);
    expect(setProjectType(p, 'tv').namingTemplate).toBe('{season}{episode}_{scene}_{setup}');
  });
});

describe('project tree', () => {
  it('groups scenes by the levels on their path, sorted naturally', () => {
    const tree = projectTree(film, [
      { file: 'b.blk', scene: withPath({ act: 1, seq: 10, scene: 2 }) },
      { file: 'a.blk', scene: withPath({ act: 1, seq: 3, scene: 14 }) },
      { file: 'c.blk', scene: withPath({ act: 2, scene: 1 }) },
      { file: 'loose.blk', scene: withPath({}) },
    ]);
    expect(tree.files).toEqual(['loose.blk']);
    expect(tree.children.map((c) => c.label)).toEqual(['Act A01', 'Act A02']);
    expect(tree.children[0]!.children.map((c) => c.label)).toEqual(['Sequence SQ003', 'Sequence SQ010']);
    expect(tree.children[0]!.children[0]!.files).toEqual(['a.blk']);
    expect(tree.children[1]!.files).toEqual(['c.blk']);
  });

  it('file names follow the path code and stay unique', () => {
    expect(scenePathLabel(film, scene.path)).toBe('A01_SQ003_SC014');
    expect(sceneFileName(film, scene, ['A01_SQ003_SC014.blk'])).toBe('A01_SQ003_SC014-2.blk');
    expect(sceneFileName(film, withPath({}, 'Łódź — ulica'), [])).toBe('Lodz-ulica.blk');
  });
});

describe('location presets', () => {
  it('every built-in preset builds a valid scene with unique ids', () => {
    for (const { id } of LOCATION_PRESETS) {
      const s = presetScene(id);
      const ids = [...s.environment, ...s.lights].map((o) => o.id);
      expect(new Set(ids).size).toBe(ids.length);
      const levels = new Set(s.levels.map((l) => l.id));
      expect([...s.environment, ...s.lights.map((l) => l.transform)].every((o) => levels.has(o.levelId))).toBe(true);
    }
    expect(presetScene('stairwell').levels).toHaveLength(2);
  });

  it('a new scene takes the location only; save-as-preset strips the people', () => {
    const s = sceneFromPreset(presetScene('bar'), 'sc9', 'SC 9 — Bar', { scene: 9 });
    expect(s).toMatchObject({ id: 'sc9', name: 'SC 9 — Bar', path: { scene: 9 }, locationPresetId: 'bar', actors: [], cameras: [] });
    expect(s.beats).toHaveLength(1);
    const p = sceneAsPreset(scene, 'preset-1', 'Moja kuchnia');
    expect(p).toMatchObject({ actors: [], cameras: [], props: [], beats: [], path: {} });
    expect(p.environment).toBe(scene.environment);
  });
});

describe('scene path', () => {
  it('parses typed values', () => {
    expect(parsePathValue(' 014 ')).toBe(14);
    expect(parsePathValue('14A')).toBe('14A');
    expect(parsePathValue('  ')).toBeUndefined();
  });

  it('sets and clears one level', () => {
    const s = setScenePath(scene, 'scene', '15');
    expect(s.path).toEqual({ act: 1, seq: 3, scene: 15 });
    expect(setScenePath(s, 'seq', '').path).toEqual({ act: 1, scene: 15 });
  });
});

describe('project vocabularies', () => {
  it('replaces a word list from comma text; blank or unchanged keeps the project', () => {
    const p = newProject('p', 'P', 'game');
    expect(setVocab(p, 'characterStates', ' IDLE, CROUCH ,, IDLE ').vocab.characterStates).toEqual(['IDLE', 'CROUCH']);
    expect(setVocab(p, 'propCategories', ' , ')).toBe(p);
    expect(setVocab(p, 'extraBehaviors', p.vocab.extraBehaviors.join(', '))).toBe(p);
  });
});

describe('project optics lists', () => {
  const shipped = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('turns shipped items on and off, keeping order, custom items and at least one', () => {
    expect(toggleShipped([{ id: 'c' }, { id: 'x' }], shipped, 'a', true)).toEqual([{ id: 'a' }, { id: 'c' }, { id: 'x' }]);
    expect(toggleShipped(shipped, shipped, 'b', false)).toEqual([{ id: 'a' }, { id: 'c' }]);
    const one = [{ id: 'a' }];
    expect(toggleShipped(one, shipped, 'a', false)).toBe(one);
  });
  it('fills the 8 lens keys from a lens set', () => {
    expect(quickLensesFrom([32, 40, 50, 75, 100, 135])).toEqual([32, 40, 50, 75, 100, 135, 135, 135]);
    expect(quickLensesFrom([14, 18, 21, 24, 28, 32, 35, 40, 50, 65, 75, 85, 100, 135, 150, 200])).toEqual([14, 21, 28, 35, 65, 85, 135, 200]);
  });
});

describe('own sensors, rigs and lens sets', () => {
  it('adds them with unique ids and refuses missing values', () => {
    let p = addOwnSensor(film, 'Mój VV', 36, 24);
    expect(p.sensors.at(-1)).toMatchObject({ id: 'own-moj-vv', label: 'Mój VV', modes: [{ id: 'full', widthMm: 36, heightMm: 24 }] });
    p = addOwnSensor(p, 'Mój VV', 30, 20);
    expect(p.sensors.at(-1)!.id).toBe('own-moj-vv-2');
    expect(addOwnSensor(film, '', 36, 24)).toBe(film);
    expect(addOwnSensor(film, 'X', 0, 24)).toBe(film);

    p = addOwnRig(p, 'Our jib', 0.5, 4);
    expect(p.rigs.at(-1)).toMatchObject({ id: 'own-our-jib', heightMin: 0.5, heightMax: 4 });
    expect(addOwnRig(film, 'Bad', 3, 1)).toBe(film);

    p = addOwnLensSet(p, 'Rented primes', '18, 25 35 50 50 85mm');
    expect(p.lensSets.at(-1)).toMatchObject({ id: 'own-rented-primes', focals: [18, 25, 35, 50, 85], squeeze: 1 });
    expect(addOwnLensSet(film, 'Empty', 'none')).toBe(film);

    expect(removeOwn(p, 'rigs', 'own-our-jib').rigs.some((r) => r.id === 'own-our-jib')).toBe(false);
    expect(removeOwn(p, 'rigs', 'sticks')).toBe(p); // shipped ones are switched off elsewhere
  });
});

describe('editing an own sensor in place', () => {
  const p0 = addOwnSensor(film, 'Our VV', 36, 24);
  const id = p0.sensors.at(-1)!.id;
  const own = (p: typeof p0) => p.sensors.find((x) => x.id === id)!;

  it('renames, adds, edits and removes recording modes (always one left)', () => {
    let p = renameOwnSensor(p0, id, ' Our VV mk2 ');
    expect(own(p).label).toBe('Our VV mk2');
    p = addSensorMode(p, id, '', 30, 16.9);
    p = addSensorMode(p, id, 'Crop 4K', 24, 13.5);
    expect(own(p).modes.map((m) => [m.id, m.label])).toEqual([['full', '36 × 24 mm'], ['m2', '30 × 16.9 mm'], ['m3', 'Crop 4K']]);
    p = updateSensorMode(p, id, 'm2', { widthMm: 31 });
    expect(own(p).modes[1]).toMatchObject({ widthMm: 31, heightMm: 16.9 });
    expect(updateSensorMode(p, id, 'm2', { heightMm: 0 })).toBe(p);
    p = removeSensorMode(removeSensorMode(p, id, 'm2'), id, 'm3');
    expect(removeSensorMode(p, id, 'full')).toBe(p);
    expect(renameOwnSensor(p0, 'arri-alexa-35', 'Mine')).toBe(p0); // shipped ones are not edited
  });

  it('scenes pick the edit up: their copy follows the project definition', () => {
    const scene = { sensors: [own(p0)], rigs: undefined } as unknown as Scene;
    const p = addSensorMode(p0, id, '', 30, 20);
    expect(withOwnDefs(scene, p).sensors![0]!.modes).toHaveLength(2);
    expect(withOwnDefs(scene, p0)).toBe(scene);
  });
});

describe('new project folder', () => {
  it('cleans the name, falls back to Untitled project and never reuses a folder', () => {
    expect(projectFolderName('Kitchen: night?', [])).toBe('Kitchen night');
    expect(projectFolderName('  ', [])).toBe('Untitled project');
    expect(projectFolderName('', ['untitled project', 'Untitled project 2'])).toBe('Untitled project 3');
    expect(projectFolderName('Film.', [])).toBe('Film'); // Windows drops trailing dots
  });

  it('first scene path puts 1 at each scene level', () => {
    expect(firstScenePath(film)).toEqual({ act: 1, seq: 1, scene: 1 });
  });
});
