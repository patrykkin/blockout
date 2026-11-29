import { describe, expect, it } from 'vitest';
import { graphDrop } from './graphEdit';
import { addBranch, addChoice, addQte, ensureGame, setChoiceOptions, updateBranch } from './game';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene; // beats b1–b4
const base = ensureGame(scene, 'l0');
const { scene: withQte, id: q } = addQte(base, 'b2', { x: 0, y: 0 }, 'l0');
const { scene: withChoice, id: ch } = addChoice(withQte, 'b2', { x: 1, y: 0 }, 'l0');
const s = setChoiceOptions(withChoice, ch, 'Lie / Truth');
const branches = (x: Scene) => x.game!.branches ?? [];

describe('graph drag-to-branch', () => {
  it('✓ / ✗ onto a beat makes that branch; again re-points it; the two outcomes are separate branches', () => {
    const a = graphDrop(s, { qteId: q, outcome: 'failure' }, 'b3');
    expect(branches(a)).toEqual([{ id: 'br1', label: 'Failure', fromQteId: q, outcome: 'failure', beatIds: ['b3'] }]);
    const b = graphDrop(a, { qteId: q, outcome: 'failure' }, 'b4');
    expect(branches(b)).toHaveLength(1);
    expect(branches(b)[0]!.beatIds).toEqual(['b4']);
    const c = graphDrop(b, { qteId: q, outcome: 'success' }, 'b3');
    expect(branches(c).map((x) => [x.label, x.outcome, x.beatIds])).toEqual([
      ['Failure', 'failure', ['b4']],
      ['Success', 'success', ['b3']],
    ]);
  });

  it('an old QTE branch without an outcome counts as ✗', () => {
    const { scene: x, id } = addBranch(s, 'Fight');
    const old = updateBranch(x, id, { fromQteId: q, beatIds: ['b3'] });
    expect(branches(graphDrop(old, { qteId: q, outcome: 'failure' }, 'b4'))).toEqual([{ id, label: 'Fight', fromQteId: q, beatIds: ['b4'] }]);
  });

  it('an option onto empty space makes a new beat in its branch; a beat moves out of the branch it was in', () => {
    const a = graphDrop(s, { choiceId: ch, option: 'Lie' }, null);
    expect(a.beats.map((b) => b.id)).toEqual([...s.beats.map((b) => b.id), 'b5']);
    expect(branches(a)[0]).toMatchObject({ label: 'Lie', fromChoiceId: ch, option: 'Lie', beatIds: ['b5'] });
    const b = graphDrop(a, { choiceId: ch, option: 'Truth' }, 'b5');
    expect(branches(b).map((x) => [x.option, x.beatIds])).toEqual([
      ['Lie', []],
      ['Truth', ['b5']],
    ]);
  });

  it("a branch's end onto a main beat rejoins there, onto Out gets its own exit; other drops change nothing", () => {
    const a = graphDrop(s, { qteId: q, outcome: 'failure' }, 'b3');
    const rejoined = graphDrop(a, { branchId: 'br1' }, 'b2');
    expect(branches(rejoined)[0]!.rejoinBeatId).toBe('b2');
    expect(branches(graphDrop(rejoined, { branchId: 'br1' }, 'exit'))[0]!.exit).toBeDefined();
    expect(graphDrop(a, { branchId: 'br1' }, 'b3')).toBe(a); // its own beat
    expect(graphDrop(a, { branchId: 'br1' }, null)).toBe(a);
    expect(graphDrop(s, { qteId: q, outcome: 'failure' }, 'entry')).toBe(s);
    expect(graphDrop(scene, { qteId: q, outcome: 'failure' }, 'b3')).toBe(scene); // no game layer
  });
});
