/**
 * Setups: cameras that roll together share `Camera.setup` and make one setup (14B on A, B and C cam);
 * every other camera is a setup of its own. Setup letters follow the first camera of each setup.
 */
import type { Camera, Id, Scene } from './types';
import { setupLabel, setupLetters } from './naming';

export function sceneNumber(scene: Scene): string | number {
  return scene.path.scene ?? scene.path.sc ?? '';
}

/** Cameras grouped into setups, in shot list order (a setup sits where its first camera is). */
export function setupsOf(scene: Scene): Camera[][] {
  const out: Camera[][] = [];
  const byKey = new Map<Id, Camera[]>();
  for (const c of scene.cameras) {
    const group = c.setup ? byKey.get(c.setup) : undefined;
    if (group) group.push(c);
    else {
      const g = [c];
      out.push(g);
      if (c.setup) byKey.set(c.setup, g);
    }
  }
  return out;
}

/** Which setup a camera belongs to, and its camera letter (A, B…) when the setup rolls on more than one. */
export function setupPlace(scene: Scene, cam: Camera): { index: number; letter: string | null; unit: string | null } {
  const groups = setupsOf(scene);
  const index = groups.findIndex((g) => g.includes(cam));
  const g = groups[index] ?? [];
  const letter = g.length > 1 ? setupLetters(g.indexOf(cam)) : null;
  return { index, letter, unit: letter && `${letter} cam` };
}

/** Camera letters of the cameras in multi-camera setups, by camera id (the plan labels them). */
export function camLetters(scene: Scene): Map<Id, string> {
  const out = new Map<Id, string>();
  for (const g of setupsOf(scene)) if (g.length > 1) g.forEach((c, i) => out.set(c.id, setupLetters(i)));
  return out;
}

/** "14B", or "14B · A cam" for a camera of a multi-camera setup. */
export function setupLabelOf(scene: Scene, cam: Camera): string {
  const { index, unit } = setupPlace(scene, cam);
  const label = setupLabel(sceneNumber(scene), index);
  return unit ? `${label} · ${unit}` : label;
}

/** Cameras in setup order: each setup's cameras next to each other. */
function packed(scene: Scene): Scene {
  return { ...scene, cameras: setupsOf(scene).flat() };
}

/** These cameras (and the setups they are in) roll together as one setup, where the first of them is. */
export function rollTogether(scene: Scene, ids: Id[]): Scene {
  const picked = scene.cameras.filter((c) => ids.includes(c.id));
  if (picked.length < 2) return scene;
  const key = picked[0]!.setup ?? picked[0]!.id;
  const joined = new Set(picked.flatMap((c) => (c.setup ? [c.setup] : [])));
  const cameras = scene.cameras.map((c) => (ids.includes(c.id) || (c.setup && joined.has(c.setup)) ? { ...c, setup: key } : c));
  return packed({ ...scene, cameras });
}

/** The camera becomes a setup of its own; a setup left with one camera is a plain setup again. */
export function splitFromSetup(scene: Scene, id: Id): Scene {
  const key = scene.cameras.find((c) => c.id === id)?.setup;
  if (!key) return scene;
  const rest = scene.cameras.filter((c) => c.id !== id && c.setup === key);
  const plain = (c: Camera): Camera => {
    const { setup: _, ...own } = c;
    return own;
  };
  return { ...scene, cameras: scene.cameras.map((c) => (c.id === id || (rest.length < 2 && c.setup === key) ? plain(c) : c)) };
}
