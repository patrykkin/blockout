/**
 * Setup order: what changes between two setups shot one after the other, and the order with the fewest changes.
 * A setup is one camera or several rolling together (`model/setups.ts`); they move as one.
 * Turnaround: the next setup's A cam looks the other way (over 90° apart), so the crew moves to the other half of the set.
 * Relight: the next setup sees a light the last one didn't, so it has to move out of frame.
 * Rig change: each new rig's setup time plus a fixed extra.
 * The setup marked Shoot first goes first, else the master (the setup with the widest frame).
 */
import type { Camera, Id, Scene, Vec2 } from './types';
import { cameraRot, rigOf, shotInfo } from './camera';
import { occluders, visibleFrustum } from './sight';
import { setupsOf } from './setups';

export const TURNAROUND_MIN = 15;
export const RELIGHT_MIN = 15;
export const RIG_EXTRA_MIN = 10;
const SIGHT = 50; // m: a light anywhere in view counts, not only near the subject
const EXACT_MAX = 12; // setups: exact search up to here (2^n · n² steps), greedy above

export interface SetupChange {
  turnaround: boolean;
  relight: boolean;
  rig: boolean;
  changes: number;
  minutes: number;
}

function inside(p: Vec2, poly: Vec2[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

function seenLights(scene: Scene, cams: Camera[]): Set<Id> {
  const out = new Set<Id>();
  for (const cam of cams) {
    const lid = cam.transform.levelId;
    const view = visibleFrustum(scene, cam, occluders(scene, lid), SIGHT);
    for (const l of scene.lights) if (l.transform.levelId === lid && inside(l.transform.pos, view)) out.add(l.id);
  }
  return out;
}

function change(scene: Scene, a: Camera[], b: Camera[], seenA: Set<Id>, seenB: Set<Id>): SetupChange {
  const turn = cameraRot(scene, b[0]!) - cameraRot(scene, a[0]!);
  const turnaround = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > Math.PI / 2;
  const relight = [...seenB].some((id) => !seenA.has(id));
  const had = new Set(a.map((c) => c.rig.rigId));
  const newRigs = b.filter((c) => !had.has(c.rig.rigId));
  const rigMinutes = newRigs.reduce((sum, c) => sum + (rigOf(c, scene)?.setupMinutes ?? 0) + RIG_EXTRA_MIN, 0);
  const rig = newRigs.length > 0;
  const minutes = (turnaround ? TURNAROUND_MIN : 0) + (relight ? RELIGHT_MIN : 0) + rigMinutes;
  return { turnaround, relight, rig, changes: Number(turnaround) + Number(relight) + Number(rig), minutes };
}

/** What changes going from setup a to setup b (each: its cameras, A cam first). */
export function setupChange(scene: Scene, a: Camera[], b: Camera[]): SetupChange {
  return change(scene, a, b, seenLights(scene, a), seenLights(scene, b));
}

/** Changes and minutes of shooting the cameras in this order (cameras rolling together count once). */
export function orderCost(scene: Scene, ids: Id[]): { changes: number; minutes: number } {
  const groups = setupsOf(applySetupOrder(scene, ids));
  let changes = 0;
  let minutes = 0;
  for (let i = 1; i < groups.length; i++) {
    const c = setupChange(scene, groups[i - 1]!, groups[i]!);
    changes += c.changes;
    minutes += c.minutes;
  }
  return { changes, minutes };
}

/** Widest frame of a setup, metres (0 when no camera is aimed). */
const width = (scene: Scene, g: Camera[]) => Math.max(0, ...g.map((c) => shotInfo(scene, c)?.frameWidth ?? 0));

/**
 * Camera ids in setup order: the master (widest frame) first, then the fewest changes, then the fewest minutes.
 * The current order when nothing beats it.
 */
export function bestSetupOrder(scene: Scene): Id[] {
  const groups = setupsOf(scene);
  const n = groups.length;
  const current = groups.flat().map((c) => c.id);
  if (n < 2) return current;
  const widths = groups.map((g) => width(scene, g));
  const marked = groups.findIndex((g) => g.some((c) => c.id === scene.firstSetup));
  const start = marked >= 0 ? marked : widths.indexOf(Math.max(...widths));
  const seen = groups.map((g) => seenLights(scene, g));
  // One number per step: changes first, minutes only break ties (a step is never 1000 min).
  const w = groups.map((a, i) => groups.map((b, j) => (i === j ? 0 : ((c) => c.changes * 1000 + c.minutes)(change(scene, a, b, seen[i]!, seen[j]!)))));
  const cost = (order: number[]) => order.slice(1).reduce((sum, j, k) => sum + w[order[k]!]![j]!, 0);
  let best: number[] = [];
  if (n <= EXACT_MAX) {
    // Shortest path from the master through every setup: dp[mask][j] = cheapest order of `mask` ending at j.
    const full = 1 << n;
    const dp = new Float64Array(full * n).fill(Infinity);
    const prev = new Int8Array(full * n).fill(-1);
    dp[(1 << start) * n + start] = 0;
    for (let mask = 1; mask < full; mask++)
      for (let j = 0; j < n; j++) {
        const here = dp[mask * n + j]!;
        if (!(mask & (1 << j)) || here === Infinity) continue;
        for (let k = 0; k < n; k++) {
          if (mask & (1 << k)) continue;
          const at = (mask | (1 << k)) * n + k;
          if (here + w[j]![k]! < dp[at]!) {
            dp[at] = here + w[j]![k]!;
            prev[at] = j;
          }
        }
      }
    let end = 0;
    for (let j = 1; j < n; j++) if (dp[(full - 1) * n + j]! < dp[(full - 1) * n + end]!) end = j;
    for (let mask = full - 1, j = end; j >= 0; ) {
      best.unshift(j);
      const p = prev[mask * n + j]!;
      mask &= ~(1 << j);
      j = p;
    }
  } else {
    // shortcut: greedy nearest step from the master, not always the best order; upgrade if scenes reach 13+ setups often.
    best = [start];
    const left = new Set(groups.map((_, i) => i).filter((i) => i !== start));
    while (left.size) {
      const last = best.at(-1)!;
      const next = [...left].reduce((a, b) => (w[last]![b]! < w[last]![a]! ? b : a));
      best.push(next);
      left.delete(next);
    }
  }
  const now = groups.map((_, i) => i);
  const keep = now[0] === start && cost(now) <= cost(best);
  return keep ? current : best.flatMap((i) => groups[i]!.map((c) => c.id));
}

/** Mark this camera's setup to be shot first (and move it to the top), or unmark it. */
export function shootFirst(scene: Scene, id: Id): Scene {
  const group = setupsOf(scene).find((g) => g.some((c) => c.id === id));
  if (!group) return scene;
  if (group.some((c) => c.id === scene.firstSetup)) {
    const { firstSetup: _, ...rest } = scene;
    return rest;
  }
  const ids = [...group, ...scene.cameras.filter((c) => !group.includes(c))].map((c) => c.id);
  return { ...applySetupOrder(scene, ids), firstSetup: id };
}

/** Put the cameras (setups) in this order. */
export function applySetupOrder(scene: Scene, ids: Id[]): Scene {
  const byId = new Map(scene.cameras.map((c) => [c.id, c]));
  return { ...scene, cameras: ids.map((id) => byId.get(id)!).filter(Boolean) };
}
