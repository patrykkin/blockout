/**
 * Scene actions shared by the keyboard (App), the selection bar and the long-press menu (plan),
 * so a tablet without a keyboard can do everything a shortcut does.
 */
import { rollTogether } from '../model/setups';
import { QUICK_LENSES, RIGS } from '../model/defaults';
import { PRESETS, applyCoverage, presetMembers } from '../model/groups';
import { canDuplicate, deleteObject, duplicateAt, duplicatePrefix, findTransform, newId } from '../model/scene';
import { propTransform } from '../model/props';
import type { Id, Scene, Vec2 } from '../model/types';
import { useProjectStore } from './projectStore';
import { useSceneStore } from './sceneStore';

/** Lens focal lengths on keys 1–8: the project's set when a project is open. */
export const quickLenses = () => useProjectStore.getState().project?.quickLenses ?? QUICK_LENSES;
/** Rigs R cycles through: the project's, else the shipped ones. */
export const projectRigs = () => useProjectStore.getState().project?.rigs ?? RIGS;

/** Last G press: pressing G again right after it swaps in the next preset instead of stacking cameras. */
let lastCoverage: { result: Scene; anchor: string; index: number } | null = null;

/**
 * G: coverage preset, cycling dialogue → triangle → 2v2 → circle → walk-and-talk.
 * Two or more actors selected (Shift+click / marquee): exactly those actors, presets that fit their count.
 * One actor selected: around it, with its nearest partners.
 */
/** The selected cameras (2+) roll together as one setup. */
export function rollSelected() {
  const s = useSceneStore.getState();
  const ids = s.history.present.cameras.filter((c) => s.selectedIds.includes(c.id)).map((c) => c.id);
  if (ids.length > 1) s.apply((sc) => rollTogether(sc, ids));
}

export function coverageKey() {
  const s = useSceneStore.getState();
  // Actors picked directly, or through a selected camera: the actor it aims at, or its group's members.
  const sc0 = s.history.present;
  const isActor = (id: Id) => sc0.actors.some((a) => a.id === id);
  const viaCamera = (id: Id): Id[] => {
    const t = sc0.cameras.find((c) => c.id === id)?.target;
    if (t?.kind === 'actor') return [t.id];
    if (t?.kind === 'group') return sc0.groups.find((g) => g.id === t.id)?.members ?? [];
    return [];
  };
  const picked = [...new Set(s.selectedIds.flatMap((id) => (isActor(id) ? [id] : viaCamera(id))))].filter(isActor);
  const anchor = s.selectedId && isActor(s.selectedId) ? s.selectedId : picked.at(-1);
  if (picked.length < 2 && !anchor) {
    s.setError('G: select an actor (or a camera aimed at one) to build coverage around. Shift+click more actors to pick the group.');
    return;
  }
  const key = picked.length >= 2 ? picked.join('+') : anchor!;
  let start = 0;
  if (lastCoverage && lastCoverage.result === s.history.present && lastCoverage.anchor === key) {
    s.undo(); // net effect stays one undo step: the previous preset is replaced, not stacked
    start = lastCoverage.index + 1;
  }
  const base = useSceneStore.getState().history.present;
  for (let k = 0; k < PRESETS.length; k++) {
    const i = (start + k) % PRESETS.length;
    const preset = PRESETS[i]!;
    const members = picked.length >= 2 ? (picked.length >= preset.min && picked.length <= preset.max ? picked : null) : presetMembers(base, anchor!, preset.kind);
    if (!members) continue;
    if (applyCoverage(base, preset.kind, members, s.activeBeatId) === base) continue; // already covered this way: try the next preset
    s.apply((sc) => applyCoverage(sc, preset.kind, members, s.activeBeatId));
    lastCoverage = { result: useSceneStore.getState().history.present, anchor: key, index: i };
    s.setNotice(`G · ${preset.label} · ${members.length} actors · G again = next preset`);
    return;
  }
  if (PRESETS.some((p) => (picked.length >= 2 ? picked.length >= p.min && picked.length <= p.max : presetMembers(base, anchor!, p.kind)))) {
    s.setNotice('G · every preset that fits these actors is already on the overhead');
    return;
  }
  s.setError(
    picked.length >= 2
      ? `G: no preset for ${picked.length} actors (presets take 2–6).`
      : 'G: not enough actors — dialogue needs at least 2 on the same level.',
  );
}

/** Del, or the Delete button on the selection bar. */
export function deleteSelected() {
  const s = useSceneStore.getState();
  if (s.selectedIds.length === 0) return;
  s.apply((sc) => s.selectedIds.reduce(deleteObject, sc)); // one undo step for the whole selection
  s.select(null);
}

/** Plan point under the mouse and the level shown, kept by the plan for ⌘V. Not state: nothing re-renders on mouse moves. */
export const planPointer: { p: Vec2 | null; levelId: Id } = { p: null, levelId: '' };

/** ⌘C: remember the selected object for pasting. False when there is nothing copyable selected. */
export function copySelected(): boolean {
  const s = useSceneStore.getState();
  const id = s.selectedId;
  if (!id || !canDuplicate(s.history.present, id)) return false;
  s.setClipboard(id);
  s.setNotice('Copied · ⌘V pastes under the pointer');
  return true;
}

/** ⌘V / menu Paste: a copy of the clipboard object at `at` (default: under the pointer, else next to the original). */
export function pasteClipboard(at?: { p: Vec2; levelId: Id }) {
  const s = useSceneStore.getState();
  const scene = s.history.present;
  const id = s.clipboard;
  if (!id) return;
  if (!canDuplicate(scene, id)) {
    s.setError('Paste: the copied object was deleted. Copy something again (⌘C or right-click → Copy).');
    return;
  }
  const prop = scene.props.find((x) => x.id === id);
  const t = prop ? propTransform(scene, prop, s.activeBeatId) : findTransform(scene, id);
  const where = at ?? (planPointer.p ? { p: planPointer.p, levelId: planPointer.levelId } : t && { p: { x: t.pos.x + 0.5, y: t.pos.y }, levelId: t.levelId });
  if (!where) return;
  const copyId = newId(scene, duplicatePrefix(scene, id));
  s.apply((sc) => duplicateAt(sc, id, copyId, where.p, where.levelId));
  s.select(copyId);
}
