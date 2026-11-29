import { describe, expect, it } from 'vitest';
import { parseProject, parseScene, serializeScene } from './blk';
import { gameWarnings } from '../model/game';
import { sceneFolder } from '../model/library';
import { sceneFileName } from '../model/project';
import oldGameLayer from './fixtures/sc14-2026-10-old-game-layer.blk?raw';
import gameProject from '../../examples/sample-game/project.json?raw';

/** Every shipped scene: the film sample and the sample game project's cinematic. Not `_history/`: the app writes it during QA (git-ignored). */
const examples = import.meta.glob(['../../examples/**/*.blk', '!../../examples/_history/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const GAME_SCENE = '../../examples/sample-game/A01_L02_Q03/A01_L02_Q03_CIN010.blk';

/** Open, save, compare: nothing the file had may be dropped or changed. */
function roundTrip(text: string) {
  return { saved: JSON.parse(serializeScene(parseScene(text))), original: JSON.parse(text) };
}

describe('old .blk files open without loss', () => {
  it('finds the example scenes', () => {
    expect(Object.keys(examples).sort()).toEqual([GAME_SCENE, '../../examples/SC14_kitchen-night.blk'].sort());
  });

  for (const [path, text] of Object.entries(examples)) {
    it(path.replace('../../', ''), () => {
      const { saved, original } = roundTrip(text);
      expect(saved).toEqual(original);
    });
  }

  it('the sample game project.json opens', () => {
    const p = parseProject(gameProject);
    expect(p.name).toBe('Sample game');
    expect(p.type).toBe('game');
  });

  it('the sample game scene is consistent and filed where the project puts it', () => {
    const p = parseProject(gameProject);
    const scene = parseScene(examples[GAME_SCENE]!);
    expect(gameWarnings(scene)).toEqual([]);
    expect(`${sceneFolder(p, scene.path)}/${sceneFileName(p, scene, [])}`).toBe('A01_L02_Q03/A01_L02_Q03_CIN010.blk');
    // Every vocabulary word the scene uses is one the project offers.
    const g = scene.game!;
    for (const s of [g.entry.characterState, g.exit.characterState]) expect(p.vocab.characterStates).toContain(s);
    for (const b of g.branches ?? []) if (b.exit) expect(p.vocab.exitOutcomes).toContain(b.exit.then);
    expect(p.vocab.exitOutcomes).toContain(g.exit.then);
    for (const c of scene.cameras) {
      expect(p.sensors.some((s) => s.id === c.sensorId && s.modes.some((m) => m.id === c.sensorModeId))).toBe(true);
      expect(p.rigs.some((r) => r.id === c.rig.rigId)).toBe(true);
    }
  });

  it('a scene from 2026-10 with the first game layer keeps everything; only the QTE button becomes its action', () => {
    const { saved, original } = roundTrip(oldGameLayer);
    const qte = original.game.qtes[0];
    const { button, ...input } = qte.input;
    expect(saved.game.qtes[0].input).toEqual({ ...input, action: button });
    original.game.qtes[0].input = saved.game.qtes[0].input;
    expect(saved).toEqual(original);
  });
});
