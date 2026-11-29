import { describe, expect, it } from 'vitest';
import {
  GAME_ENTRY,
  GAME_EXIT,
  addBranch,
  addBranchExit,
  addChoice,
  addQte,
  addTriggerStep,
  addZone,
  addZonePolygon,
  branchExitId,
  branchGraph,
  choiceLabel,
  defaultStep,
  edgeMismatches,
  ensureGame,
  gameWarnings,
  mergeGameFields,
  forgetInGame,
  moveMoment,
  moveQte,
  moveTriggerStep,
  placeEdge,
  qteLabel,
  removeBranch,
  removeTriggerStep,
  replaceTriggerStep,
  setChoiceOptions,
  updateBranch,
  updateChoice,
  updateEdge,
  updateGame,
  updateQte,
} from './game';
import { deleteObject, findTransform, setTransform } from './scene';
import { deleteBeat } from './beats';
import { setShapePoint, translateShape } from './walls';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;

describe('game layer: entry and exit', () => {
  it('first I/O click creates the layer; edges move and rotate like any plan object', () => {
    expect(scene.game).toBeUndefined();
    let s = placeEdge(scene, 'entry', { x: 1, y: 1 }, 'l0');
    expect(s.game!.entry).toMatchObject({ pos: { x: 1, y: 1 }, levelId: 'l0', characterState: 'IDLE', transition: { kind: 'cut' } });
    expect(s.game!.exit.then).toBe('NEXT SCENE');
    expect(ensureGame(s, 'l0')).toBe(s);

    s = setTransform(s, GAME_EXIT, { pos: { x: 7, y: 5 }, rot: Math.PI });
    expect(findTransform(s, GAME_EXIT)).toEqual({ pos: { x: 7, y: 5 }, rot: Math.PI, levelId: 'l0' });
    s = updateEdge(s, 'entry', { characterState: 'RUN', transition: { kind: 'seamless', duration: 0.5, curve: 'easeOut' } });
    expect(s.game!.entry.transition.duration).toBe(0.5);
    expect(deleteObject(s, GAME_ENTRY).game!.entry).toBe(s.game!.entry);
  });

  it('warns when the next scene does not pick up the exit state', () => {
    const a = updateEdge(ensureGame(scene, 'l0'), 'exit', { characterState: 'RUN', weaponDrawn: true });
    const b = ensureGame(scene, 'l0');
    expect(edgeMismatches(a, b)).toEqual(['State: exit RUN, entry IDLE', 'Weapon: drawn at exit, holstered at entry']);
    expect(edgeMismatches(a, updateEdge(b, 'entry', { characterState: 'RUN', weaponDrawn: true }))).toEqual([]);
    expect(edgeMismatches(updateEdge(a, 'exit', { then: 'COMBAT' }), b)).toEqual([]); // gameplay in between
    expect(edgeMismatches(a, scene)).toEqual([]); // no game layer
  });
});

describe('game layer: trigger steps', () => {
  it('adds, edits, reorders and removes steps in order', () => {
    let s = ensureGame(scene, 'l0');
    s = addTriggerStep(s, defaultStep(s, 'input'));
    s = addTriggerStep(s, defaultStep(s, 'lookAt'));
    expect(s.game!.trigger.map((t) => t.kind)).toEqual(['input', 'lookAt']);
    expect(s.game!.trigger[1]).toMatchObject({ targetId: 'p1', angleDeg: 15 });
    s = replaceTriggerStep(s, 0, { kind: 'input', button: '△ / Y', mode: 'hold', holdSeconds: 1.5, onEarlyRelease: 'cancel' });
    s = moveTriggerStep(s, 0, 1);
    expect(s.game!.trigger.map((t) => t.kind)).toEqual(['lookAt', 'input']);
    expect(moveTriggerStep(s, 1, 1)).toBe(s);
    s = removeTriggerStep(s, 0);
    expect(s.game!.trigger).toEqual([{ kind: 'input', button: '△ / Y', mode: 'hold', holdSeconds: 1.5, onEarlyRelease: 'cancel' }]);
  });

  it('first trigger zone becomes a volume step; the zone moves and reshapes; deleting it drops the step', () => {
    let s = updateGame(ensureGame(scene, 'l0'), { playerActorId: 'mara' });
    s = addZone(s, 'z1', 'l0', { x: 1, y: 1 });
    expect(s.game!.trigger).toEqual([{ kind: 'volume', zoneId: 'z1', actorId: 'mara', once: true }]);
    s = addZone(s, 'z2', 'l0', { x: 5, y: 5 });
    expect(s.game!.trigger).toHaveLength(1);
    s = translateShape(s, 'z1', { x: 1, y: 0 });
    s = setShapePoint(s, 'z1', 2, { x: 4, y: 4 });
    const z = s.environment.find((e) => e.id === 'z1');
    expect(z?.kind === 'zone' && z.polygon).toEqual([{ x: 1, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 4 }, { x: 1, y: 2 }]);
    expect(deleteObject(s, 'z1').game!.trigger).toEqual([]);
  });
});

describe('game layer: QTEs, branches, player, warnings', () => {
  it('QTEs get their own ids, move, and leave branches when deleted', () => {
    const a = addQte(scene, 'b3', { x: 4, y: 3 }, 'l0');
    const b = addQte(a.scene, 'b4', { x: 5, y: 3 }, 'l0');
    expect([a.id, b.id]).toEqual(['q1', 'q2']);
    expect(addQte(scene, 'b3', { x: 4, y: 3 }, 'l0', 1.5).scene.game!.qtes[0]!.at).toBe(1.5); // at the playhead
    expect(addChoice(scene, 'b3', { x: 4, y: 3 }, 'l0', 2).scene.game!.choices![0]!.at).toBe(2);
    // Project defaults (Options); junk from a hand-edited project.json falls back to the built-in ones.
    expect(addQte(scene, 'b3', { x: 4, y: 3 }, 'l0', 0, { mode: 'hold', windowSeconds: 2, timeScale: 0.5 }).scene.game!.qtes[0]).toMatchObject({ input: { mode: 'hold' }, windowSeconds: 2, timeScale: 0.5 });
    expect(addQte(scene, 'b3', { x: 4, y: 3 }, 'l0', 0, { mode: 'nope' as 'hold', windowSeconds: -1 }).scene.game!.qtes[0]).toMatchObject({ input: { mode: 'press' }, windowSeconds: 1, timeScale: 1 });
    expect(addChoice(scene, 'b3', { x: 4, y: 3 }, 'l0', 0, { windowSeconds: 8 }).scene.game!.choices![0]).toMatchObject({ windowSeconds: 8, timeScale: 1 });
    let s = updateQte(b.scene, 'q1', { input: { mode: 'mash', action: 'Break free' }, timeScale: 0.5, success: { goToBeatId: 'b4' } });
    s = moveQte(s, 'q1', { x: 3, y: 3 });
    expect(s.game!.qtes[0]).toMatchObject({ pos: { x: 3, y: 3 }, timeScale: 0.5, success: { goToBeatId: 'b4' } });

    const br = addBranch(s);
    s = updateBranch(br.scene, br.id, { label: 'Mara fails', fromQteId: 'q1', beatIds: ['b4'] });
    expect(s.game!.branches).toEqual([{ id: 'br1', label: 'Mara fails', fromQteId: 'q1', beatIds: ['b4'] }]);
    s = deleteObject(s, 'q1');
    expect(s.game!.qtes.map((q) => q.id)).toEqual(['q2']);
    expect(s.game!.branches).toEqual([{ id: 'br1', label: 'Mara fails', beatIds: ['b4'] }]);
    expect(removeBranch(s, 'br1').game!.branches).toEqual([]);
  });

  it('deleting the player unsets it; warnings name what is missing', () => {
    let s = updateGame(ensureGame(scene, 'l0'), { playerActorId: 'jonas', skippableFromBeatId: 'b2' });
    expect(gameWarnings(s)).toEqual(['No trigger steps: nothing starts this cinematic.']);
    s = deleteObject(s, 'jonas');
    expect(s.game!.playerActorId).toBeUndefined();
    s = addTriggerStep(s, { kind: 'volume', zoneId: 'nope', once: true });
    s = addTriggerStep(s, { kind: 'script', event: ' ' });
    s = addBranch(s, 'Empty').scene;
    expect(gameWarnings(s)).toEqual([
      'Step 1: volume has no zone. Draw one with Z.',
      'Step 2: script step has no event name.',
      'No player character set.',
      'Empty: no beats.',
    ]);
    expect(updateGame(s, { skippableFromBeatId: undefined }).game).not.toHaveProperty('skippableFromBeatId');
    expect(gameWarnings(scene)).toEqual([]);
  });
});

describe('drawn zones', () => {
  const base = JSON.parse(example) as Scene;
  it('keeps the outline, drops the closing point, refuses fewer than 3 corners', () => {
    const tri = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 2 }];
    const s = addZonePolygon(base, 'z1', 'l0', [...tri, tri[0]!]);
    expect(s.environment.at(-1)).toMatchObject({ kind: 'zone', polygon: tri });
    expect(s.game?.trigger[0]).toMatchObject({ kind: 'volume', zoneId: 'z1' });
    expect(addZonePolygon(base, 'z2', 'l0', tri.slice(0, 2))).toBe(base);
    expect(addZonePolygon(base, 'z2', 'l0', [tri[0]!, tri[1]!, tri[0]!])).toBe(base); // closed after 2 corners
  });
});

describe('game fields on props and extras', () => {
  it('drops unset flags and empty objects', () => {
    expect(mergeGameFields<{ pickup?: boolean; interactable?: boolean }>({ pickup: true }, { interactable: true })).toEqual({ pickup: true, interactable: true });
    expect(mergeGameFields({ pickup: true }, { pickup: false })).toBeUndefined();
    expect(mergeGameFields<{ npcType?: string; loop?: boolean }>(undefined, { npcType: 'patrol', loop: false })).toEqual({ npcType: 'patrol' });
  });
  it('forgets a deleted trigger zone on props', () => {
    const s = { ...scene, props: scene.props.map((p, i) => (i === 0 ? { ...p, game: { pickup: true, triggerId: 'z1' } } : p)) };
    expect(forgetInGame(s, 'z1').props[0]!.game).toEqual({ pickup: true });
  });
});

describe('QTE labels', () => {
  it('reads the input type, with the action name when there is one', () => {
    const q = { id: 'q1', beatId: 'b1', at: 0, input: { mode: 'direction' as const }, windowSeconds: 1, timeScale: 1, success: {}, failure: {} };
    expect(qteLabel(q)).toBe('Direction');
    expect(qteLabel({ ...q, input: { mode: 'press', action: 'Dodge' } })).toBe('Press · Dodge');
  });
});

describe('flow graph', () => {
  // B1 → B2 → B3 → B4. A QTE in B2: success jumps to B4, failure goes to checkpoint CP2; branch "Fight" (B3) starts from it.
  const base = ensureGame(scene, 'l0');
  const { scene: withQte, id: qte } = addQte(base, 'b2', { x: 0, y: 0 }, 'l0');
  const qd = updateQte(withQte, qte, { timeScale: 0.5, success: { goToBeatId: 'b4' }, failure: { checkpoint: 'CP2' } });
  const { scene: withBranch, id: br } = addBranch(qd, 'Fight');
  const s = updateBranch(withBranch, br, { fromQteId: qte, beatIds: ['b3'] });
  const edges = (g: ReturnType<typeof branchGraph>, kind?: string) => g.edges.filter((e) => !kind || e.kind === kind).map((e) => `${e.from}>${e.to}`);

  it('reads left to right: trigger steps, entry, beats, exit, each node saying what happens', () => {
    const t = addTriggerStep(addTriggerStep(base, defaultStep(base, 'input')), defaultStep(base, 'script'));
    const g = branchGraph(t);
    expect(g.nodes.map((n) => [n.id, n.kind, n.col, n.row])).toEqual([
      ['t0', 'trigger', 0, 0],
      ['t1', 'trigger', 1, 0],
      ['entry', 'entry', 2, 0],
      ['b1', 'beat', 3, 0],
      ['b2', 'beat', 4, 0],
      ['b3', 'beat', 5, 0],
      ['b4', 'beat', 6, 0],
      ['exit', 'exit', 7, 0],
    ]);
    expect(edges(g)).toEqual(['t0>t1', 't1>entry', 'entry>b1', 'b1>b2', 'b2>b3', 'b3>b4', 'b4>exit']);
    expect(g.nodes[0]).toMatchObject({ title: '✕ / A tap' });
    expect(g.nodes[1]).toMatchObject({ title: 'Script', detail: 'OnCinematicStart' });
    expect(g.nodes[2]!.title).toBe('In · IDLE');
    expect(g.nodes.at(-1)!.title).toBe('Out · NEXT SCENE');
    expect(branchGraph(scene).nodes).toEqual([]); // no game layer, no graph
  });

  it('a QTE is its own decision node after its beat: ✓ to its jump, ✗ to a checkpoint; a branch leaves from it', () => {
    const g = branchGraph(s);
    const node = (id: string) => g.nodes.find((n) => n.id === id)!;
    expect(node(qte)).toMatchObject({ kind: 'qte', col: 3, row: 0, title: 'QTE Press', detail: '1 s · slow ×0.5' });
    expect(node('b3')).toMatchObject({ col: 4, row: 1 });
    expect(node('cp:CP2')).toMatchObject({ kind: 'checkpoint', col: 3, row: 2, title: '↺ CP2' });
    expect(edges(g, 'flow')).toEqual(['entry>b1', 'b1>b2', 'b2>q1', 'b4>exit']);
    expect(edges(g, 'success')).toEqual(['q1>b4']);
    expect(edges(g, 'failure')).toEqual(['q1>cp:CP2']);
    expect(edges(g, 'branch')).toEqual(['q1>b3', 'b3>b4']);
    expect(g.edges.find((e) => e.kind === 'branch')!.label).toBe('✗ Fight'); // no outcome = the failure path
    expect(g.edges.find((e) => e.from === qte && e.kind === 'success')!.label).toBe('✓');
    // A ✓ branch takes success: its first edge says ✓, and the QTE's main line becomes the ✗ path.
    const won = branchGraph(updateBranch(s, br, { outcome: 'success' }));
    expect(won.edges.find((e) => e.kind === 'branch')!.label).toBe('✓ Fight');
    expect(won.edges.find((e) => e.from === qte && e.to === 'b4')).toMatchObject({ kind: 'failure', label: '✗' });
  });

  it('a QTE without a jump continues to the next beat; a branch without a QTE starts from the main beat before it', () => {
    const { scene: plain, id } = addQte(base, 'b1', { x: 0, y: 0 }, 'l0');
    expect(edges(branchGraph(plain), 'success')).toEqual([`${id}>b2`]);
    const { scene: t, id: b } = addBranch(base, 'Stealth');
    expect(edges(branchGraph(updateBranch(t, b, { beatIds: ['b4'] })), 'branch')).toEqual(['b3>b4', 'b4>exit']);
  });

  it('a branch with its own exit ends there, on its own row', () => {
    const own = updateEdge(addBranchExit(s, br), `exit:${br}`, { then: 'DEATH' });
    const g = branchGraph(own);
    expect(g.nodes.find((n) => n.id === `exit:${br}`)).toMatchObject({ kind: 'exit', title: 'Out · DEATH', col: 5, row: 1 });
    expect(edges(g, 'branch')).toEqual(['q1>b3', `b3>exit:${br}`]);
    expect(edges(g, 'flow')).toContain('b4>exit'); // the main line keeps the scene's exit
  });
});

describe('branch exits on the plan', () => {
  const { scene: withBranch, id: br } = addBranch(placeEdge(scene, 'exit', { x: 4, y: 1 }, 'l0'), 'Fail');
  const s = addBranchExit(withBranch, br);
  const id = branchExitId(br);

  it('starts as a copy of the scene exit, 1.5 m below it, and moves like any object', () => {
    expect(findTransform(s, id)).toEqual({ pos: { x: 4, y: 2.5 }, rot: 0, levelId: 'l0' });
    const moved = setTransform(s, id, { pos: { x: 6, y: 3 }, rot: 1 });
    expect(moved.game!.branches![0]!.exit).toMatchObject({ pos: { x: 6, y: 3 }, rot: 1 });
    expect(moved.game!.exit.pos).toEqual({ x: 4, y: 1 }); // the scene exit stays
  });

  it('delete removes only the exit: the branch rejoins the main line', () => {
    const d = deleteObject(s, id);
    expect(d.game!.branches![0]).toEqual({ id: br, label: 'Fail', beatIds: [] });
  });
});

describe('choices (dialogue decisions)', () => {
  // B2 has a choice Lie / Truth; branch "Caught" (B3) is the Lie option, rejoining at B4... or not.
  const base = ensureGame(scene, 'l0');
  const { scene: withChoice, id: ch } = addChoice(base, 'b2', { x: 1, y: 1 }, 'l0');
  const opts = setChoiceOptions(withChoice, ch, 'Lie / Truth, Truth /  ');
  const { scene: withBranch, id: br } = addBranch(opts, 'Caught');
  const s = updateBranch(withBranch, br, { fromChoiceId: ch, option: 'Lie', beatIds: ['b3'] });
  const edges = (g: ReturnType<typeof branchGraph>) => g.edges.map((e) => `${e.from}>${e.to}${e.label ? ` ${e.label}` : ''}`);

  it('has its own ids, options without repeats, the first one as default, and moves on the plan', () => {
    const c = opts.game!.choices![0]!;
    expect(c).toMatchObject({ id: 'ch1', beatId: 'b2', options: ['Lie', 'Truth'], defaultOption: 'Lie' });
    expect(addChoice(withChoice, 'b1', { x: 0, y: 0 }, 'l0').id).toBe('ch2');
    expect(choiceLabel(c)).toBe('Lie ⏱ / Truth');
    expect(moveMoment(opts, ch, { x: 3, y: 2 }).game!.choices![0]!.pos).toEqual({ x: 3, y: 2 });
    expect(setChoiceOptions(opts, ch, ' / ')).toBe(opts); // no options: unchanged
  });

  it('renaming an option keeps its branch and default by position', () => {
    const r = setChoiceOptions(s, ch, 'Bluff / Truth');
    expect(r.game!.choices![0]).toMatchObject({ options: ['Bluff', 'Truth'], defaultOption: 'Bluff' });
    expect(r.game!.branches![0]!.option).toBe('Bluff');
  });

  it('graph: the taken option leaves on the branch, the others stay on the main line; rejoin at a chosen beat', () => {
    const g = branchGraph(s);
    expect(g.nodes.find((n) => n.id === ch)).toMatchObject({ kind: 'choice', title: 'Choice · 2 options', detail: 'Lie ⏱ / Truth · 5 s', col: 3, row: 0 });
    expect(edges(g)).toContain(`${ch}>b4 Truth`);
    expect(edges(g)).toContain(`${ch}>b3 Lie ⏱ · Caught`);
    expect(edges(g)).toContain('b3>b4');
    const back = branchGraph(updateBranch(s, br, { rejoinBeatId: 'b2' }));
    expect(edges(back)).toContain('b3>b2');
    const jump = branchGraph(updateChoice(s, ch, { goToBeatId: 'b1' }));
    expect(edges(jump)).toContain(`${ch}>b1 Truth`);
  });

  it('warnings: too few options, a default not in the list, a branch without its option', () => {
    const one = updateChoice(s, ch, { options: ['Lie'], defaultOption: 'Maybe' });
    expect(gameWarnings(one).filter((w) => w.startsWith(ch))).toEqual([`${ch}: a choice needs at least two options.`, `${ch}: default option "Maybe" is not one of its options.`]);
    expect(gameWarnings(updateBranch(s, br, { option: undefined }))).toContain(`Caught: pick which option of ${ch} leads into it.`);
  });

  it('deleting it (or its beat) frees its branches; deleting a rejoin beat clears the rejoin', () => {
    const d = deleteObject(s, ch);
    expect(d.game!.choices).toEqual([]);
    expect(d.game!.branches![0]).toEqual({ id: br, label: 'Caught', beatIds: ['b3'] });
    expect(deleteBeat(s, 'b2').game!.choices).toEqual([]);
    expect(deleteBeat(updateBranch(s, br, { rejoinBeatId: 'b4' }), 'b4').game!.branches![0]!.rejoinBeatId).toBeUndefined();
  });
});
