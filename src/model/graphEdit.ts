import type { Id, Scene } from './types';
import { addBeat } from './beats';
import { addBranch, addBranchExit, updateBranch } from './game';

/** What is dragged in the Graph: a QTE's ✓ / ✗ port, a Choice option port, or a branch's end. */
export type GraphPort = { qteId: Id; outcome: 'success' | 'failure' } | { choiceId: Id; option: string } | { branchId: Id };

/**
 * Drop a dragged port in the Graph (one undo step). `on` = the node it was dropped on (a beat id, `exit`), null = empty space.
 * - ✓ / ✗ / option onto a beat: the branch for that port gets that beat (made if there is none, re-pointed if there is);
 *   onto empty space: a new beat at the end, in that branch.
 * - A branch's end onto a main beat: it rejoins there; onto the main Out: it gets its own exit.
 * Anything else changes nothing.
 */
export function graphDrop(scene: Scene, port: GraphPort, on: string | null): Scene {
  const g = scene.game;
  if (!g) return scene;
  const branches = g.branches ?? [];
  const isBeat = (id: string | null): id is Id => !!id && scene.beats.some((b) => b.id === id);
  // Beats in a branch are off the main line.
  const onMain = (id: Id) => !branches.some((b) => b.beatIds.includes(id));

  if ('branchId' in port) {
    const br = branches.find((b) => b.id === port.branchId);
    if (!br) return scene;
    if (on === 'exit') return br.exit ? scene : addBranchExit(scene, br.id);
    if (isBeat(on) && onMain(on) && !br.beatIds.includes(on)) return updateBranch(scene, br.id, { rejoinBeatId: on, exit: undefined });
    return scene;
  }

  let s = scene;
  let beatId: Id;
  if (isBeat(on)) beatId = on;
  else if (on === null) ({ scene: s, id: beatId } = addBeat(s));
  else return scene;

  const outcome = 'qteId' in port ? port.outcome : undefined;
  const mine = (b: (typeof branches)[number]) => ('qteId' in port ? b.fromQteId === port.qteId && (b.outcome ?? 'failure') === outcome : b.fromChoiceId === port.choiceId && b.option === port.option);
  // Its beat leaves any other branch (a beat sits in one branch).
  for (const b of s.game!.branches ?? []) if (!mine(b) && b.beatIds.includes(beatId)) s = updateBranch(s, b.id, { beatIds: b.beatIds.filter((x) => x !== beatId) });
  const existing = (s.game!.branches ?? []).find(mine);
  if (existing) return updateBranch(s, existing.id, { beatIds: [beatId] });
  const r = addBranch(s, 'qteId' in port ? (outcome === 'success' ? 'Success' : 'Failure') : port.option);
  return updateBranch(r.scene, r.id, { beatIds: [beatId], ...('qteId' in port ? { fromQteId: port.qteId, outcome } : { fromChoiceId: port.choiceId, option: port.option }) });
}
