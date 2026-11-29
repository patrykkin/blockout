/**
 * Coverage presets (key G). Each preset only PROPOSES cameras; after generation they are
 * ordinary cameras the user edits. Ported from the phase-0 prototype ("dialog in 30 s").
 */
import type { Vec2 } from './types';
import { sideOfAxis } from './axis';

export interface ProposedCamera {
  pos: Vec2;
  focal: number;
  rigId: string;
  target: { kind: 'pair' } | { kind: 'actor'; index: 0 | 1 };
  note: string;
}

export interface RoomBounds {
  w: number;
  h: number;
  margin?: number;
}

function clampToRoom(p: Vec2, room?: RoomBounds): Vec2 {
  if (!room) return p;
  const m = room.margin ?? 0.25;
  return { x: Math.min(Math.max(p.x, m), room.w - m), y: Math.min(Math.max(p.y, m), room.h - m) };
}

/**
 * Dialogue: master + two OTS, all on one side of the a→b axis.
 * Side = where existing cameras stand, else the side facing the viewer (+y on the plan).
 */
export function dialogueCoverage(
  a: Vec2,
  b: Vec2,
  existingCameras: Vec2[] = [],
  room?: RoomBounds,
  names: [string, string] = ['A', 'B'],
): ProposedCamera[] {
  let ux = b.x - a.x;
  let uy = b.y - a.y;
  const len = Math.hypot(ux, uy) || 1;
  ux /= len;
  uy /= len;
  let nx = -uy;
  let ny = ux;

  const existing = existingCameras.reduce((acc, c) => acc + sideOfAxis(a, b, c), 0);
  if (existing !== 0) {
    const want = existing > 0 ? 1 : -1;
    if (sideOfAxis(a, b, { x: a.x + nx, y: a.y + ny }) !== want) {
      nx = -nx;
      ny = -ny;
    }
  } else if (ny < 0 || (ny === 0 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }

  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const n = { x: nx, y: ny };
  return [
    {
      pos: clampToRoom({ x: mid.x + nx * 2.6, y: mid.y + ny * 2.6 }, room),
      focal: 24,
      rigId: 'sticks',
      target: { kind: 'pair' },
      note: 'Master',
    },
    { pos: clampToRoom(overShoulder(a, b, n), room), ...OTS_LOOK, target: { kind: 'actor', index: 0 }, note: `OTS on ${names[0]}` },
    { pos: clampToRoom(overShoulder(b, a, n), room), ...OTS_LOOK, target: { kind: 'actor', index: 1 }, note: `OTS on ${names[1]}` },
    { pos: clampToRoom(cleanSingle(a, b, n), room), ...SINGLE_LOOK, target: { kind: 'actor', index: 0 }, note: `Single on ${names[0]}` },
    { pos: clampToRoom(cleanSingle(b, a, n), room), ...SINGLE_LOOK, target: { kind: 'actor', index: 1 }, note: `Single on ${names[1]}` },
  ];
}

const OTS_LOOK = { focal: 50, rigId: 'easyrig' };
const SINGLE_LOOK = { focal: 75, rigId: 'sticks' };
/** Clean single: this far from the actor, this far off the line to the partner (so the partner is out of frame). */
export const SINGLE_DIST = 1.8;
const SINGLE_ANGLE = 30 * (Math.PI / 180);

/** Over the shoulder of `partner` onto `subject`: behind the partner, 0.45 m to side `n`. */
function overShoulder(subject: Vec2, partner: Vec2, n: Vec2): Vec2 {
  const u = unit({ x: partner.x - subject.x, y: partner.y - subject.y });
  return add(add(partner, u, 0.9), n, 0.45);
}

/** Clean single on `subject`: toward the partner's eyeline but SINGLE_ANGLE off it, to side `n`. */
export function cleanSingle(subject: Vec2, partner: Vec2, n: Vec2): Vec2 {
  const u = unit({ x: partner.x - subject.x, y: partner.y - subject.y });
  return add(add(subject, u, Math.cos(SINGLE_ANGLE) * SINGLE_DIST), n, Math.sin(SINGLE_ANGLE) * SINGLE_DIST);
}


/* ------------------------------------------------------------------ */
/* Group presets: triangle, table 2v2, circle, walk-and-talk            */
/* ------------------------------------------------------------------ */

export interface PresetActor {
  id: string;
  name: string;
  pos: Vec2;
  rot: number;
}

/** A proposed camera for any preset. `group` = aim at the whole group (centre of its actors). */
export interface Proposal {
  pos: Vec2;
  focal: number;
  rigId: string;
  height?: number;
  target: { kind: 'group' } | { kind: 'actor'; id: string } | { kind: 'point'; p: Vec2 };
  note: string;
  /** Rides along with what it aims at (move "follow"): walk-and-talk. */
  follow?: boolean;
}

export type PresetKind = 'dialogue' | 'triangle' | 'table' | 'circle' | 'walkAndTalk';

const unit = (v: Vec2): Vec2 => {
  const l = Math.hypot(v.x, v.y);
  return l === 0 ? { x: 0, y: 1 } : { x: v.x / l, y: v.y / l };
};
const add = (a: Vec2, d: Vec2, k: number): Vec2 => ({ x: a.x + d.x * k, y: a.y + d.y * k });

export function centroid(ps: Vec2[]): Vec2 {
  return { x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length };
}

const facing = (a: PresetActor): Vec2 => ({ x: Math.cos(a.rot), y: Math.sin(a.rot) });

/** Where the group opens to: the mean of where its actors face. Null when they face each other (a closed circle). */
function openSide(actors: PresetActor[]): Vec2 | null {
  const s = actors.reduce((t, a) => add(t, facing(a), 1), { x: 0, y: 0 });
  return Math.hypot(s.x, s.y) / actors.length < 0.35 ? null : unit(s);
}

/** Wide master from the side the group opens to (else the viewer side, +y), far enough to hold everyone. */
function master(actors: PresetActor[], r: number, wide = false): Proposal {
  const c = centroid(actors.map((a) => a.pos));
  const dir = openSide(actors) ?? { x: 0, y: 1 };
  return wide
    ? { pos: add(c, dir, r + 1.5), focal: 24, rigId: 'jib', height: 2.8, target: { kind: 'group' }, note: 'Master from above' }
    : { pos: add(c, dir, r + 2.5), focal: 24, rigId: 'sticks', target: { kind: 'group' }, note: 'Master' };
}

/** Who an actor talks to: the one they face (within 60°), else the nearest. */
function partnerOf(a: PresetActor, actors: PresetActor[]): PresetActor {
  const others = actors.filter((o) => o !== a);
  const dir = (o: PresetActor) => unit({ x: o.pos.x - a.pos.x, y: o.pos.y - a.pos.y });
  const f = facing(a);
  const looks = (o: PresetActor) => dir(o).x * f.x + dir(o).y * f.y;
  const faced = others.reduce((best, o) => (looks(o) > looks(best) ? o : best));
  if (looks(faced) >= 0.5) return faced;
  const dist = (o: PresetActor) => Math.hypot(o.pos.x - a.pos.x, o.pos.y - a.pos.y);
  return others.reduce((best, o) => (dist(o) < dist(best) ? o : best));
}

/**
 * OTS and clean single on each actor, over / past the person they talk to. Both stand outside the pair's line
 * (away from the group's centre), so the two of a pair share one side, like dialogue.
 */
function perActor(actors: PresetActor[]): Proposal[] {
  const c = centroid(actors.map((a) => a.pos));
  return actors.flatMap((a) => {
    const p = partnerOf(a, actors);
    const u = unit({ x: p.pos.x - a.pos.x, y: p.pos.y - a.pos.y });
    const out = { x: (a.pos.x + p.pos.x) / 2 - c.x, y: (a.pos.y + p.pos.y) / 2 - c.y };
    let n = { x: -u.y, y: u.x };
    const d = n.x * out.x + n.y * out.y;
    if (d < -1e-9 || (Math.abs(d) <= 1e-9 && n.y < 0)) n = { x: -n.x, y: -n.y }; // centre on the line: viewer side
    const target = { kind: 'actor' as const, id: a.id };
    return [
      { pos: overShoulder(a.pos, p.pos, n), ...OTS_LOOK, target, note: `OTS on ${a.name}` },
      { pos: cleanSingle(a.pos, p.pos, n), ...SINGLE_LOOK, target, note: `Single on ${a.name}` },
    ];
  });
}

/** Split 4 people into the two sides of a table: the pairing with the shortest in-pair distances. */
export function tableSides(actors: PresetActor[]): [PresetActor[], PresetActor[]] {
  const [a, b, c, d] = actors as [PresetActor, PresetActor, PresetActor, PresetActor];
  const dist = (x: PresetActor, y: PresetActor) => Math.hypot(x.pos.x - y.pos.x, x.pos.y - y.pos.y);
  const pairings: Array<[PresetActor[], PresetActor[]]> = [
    [[a, b], [c, d]],
    [[a, c], [b, d]],
    [[a, d], [b, c]],
  ];
  const cost = ([p, q]: [PresetActor[], PresetActor[]]) => dist(p[0]!, p[1]!) + dist(q[0]!, q[1]!);
  return pairings.sort((x, y) => cost(x) - cost(y))[0]!;
}

/** Camera proposals for a preset. Dialogue reuses `dialogueCoverage` (with its 180° side logic). */
export function proposeCoverage(kind: PresetKind, actors: PresetActor[], existingCameras: Vec2[] = []): Proposal[] {
  const ps = actors.map((a) => a.pos);
  const c = centroid(ps);
  const r = Math.max(...ps.map((p) => Math.hypot(p.x - c.x, p.y - c.y)));
  if (kind === 'dialogue') {
    const [a, b] = actors as [PresetActor, PresetActor];
    return dialogueCoverage(a.pos, b.pos, existingCameras, undefined, [a.name, b.name]).map((p) => ({
      ...p,
      target: p.target.kind === 'pair' ? { kind: 'group' } : { kind: 'actor', id: actors[p.target.index]!.id },
    }));
  }
  if (kind === 'triangle') return [master(actors, r), ...perActor(actors)];
  if (kind === 'circle') return [master(actors, r, true), ...perActor(actors)];
  if (kind === 'table') {
    const [p, q] = tableSides(actors);
    const cp = centroid(p.map((a) => a.pos));
    const cq = centroid(q.map((a) => a.pos));
    const twoShot = (side: PresetActor[], sc: Vec2, other: Vec2): Proposal => ({
      pos: add(other, unit({ x: other.x - sc.x, y: other.y - sc.y }), 0.9),
      focal: 40,
      rigId: 'sticks',
      target: { kind: 'point', p: sc },
      note: `2-shot ${side.map((a) => a.name).join(' + ')}`,
    });
    return [master(actors, r), twoShot(p, cp, cq), twoShot(q, cq, cp), ...perActor(actors)];
  }
  // Walk-and-talk: they walk the way they face. Leading camera backs up in front; a side camera tracks along.
  const heading = unit(actors.reduce((s, a) => ({ x: s.x + Math.cos(a.rot), y: s.y + Math.sin(a.rot) }), { x: 0, y: 0 }));
  let side = { x: -heading.y, y: heading.x };
  if (side.y < 0 || (side.y === 0 && side.x < 0)) side = { x: -side.x, y: -side.y }; // viewer side
  return [
    { pos: add(c, heading, 2.8), focal: 32, rigId: 'steadicam', target: { kind: 'group' }, note: 'Leading 2-shot (backing up)', follow: true },
    { pos: add(c, side, 3), focal: 40, rigId: 'dolly', target: { kind: 'group' }, note: 'Side, parallel track', follow: true },
  ];
}
