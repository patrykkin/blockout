/**
 * Beat timeline in seconds. A beat's walk happens between its start and the next beat's start
 * (a key at a beat = where you are when that beat starts); the last beat holds for its duration.
 * Beats without timing get DEFAULT_BEAT_SECONDS, so a scene plays before anyone types a number.
 */
import type { Id, Scene } from './types';
import { setBeatTiming } from './beats';

export const DEFAULT_BEAT_SECONDS = 1.5;
/** Shortest beat a timeline drag makes, seconds. */
export const MIN_BEAT_SECONDS = 0.2;

export interface BeatSpan {
  id: Id;
  index: number;
  label: string;
  start: number;
  duration: number;
}

/** Each beat's start and duration in play order: typed values where given, the rest follow on. */
export function beatSpans(scene: Scene): BeatSpan[] {
  const sorted = [...scene.beats].sort((a, b) => a.index - b.index);
  const spans: BeatSpan[] = [];
  let end = 0;
  let prevStart = 0;
  sorted.forEach((b, k) => {
    const start = Math.max(b.start ?? end, prevStart); // never before the beat in front of it
    const next = sorted[k + 1]?.start;
    const duration = b.duration ?? (next !== undefined && next > start ? next - start : DEFAULT_BEAT_SECONDS);
    spans.push({ id: b.id, index: b.index, label: b.label, start, duration });
    end = start + duration;
    prevStart = start;
  });
  return spans;
}

/** Length of the whole scene, seconds. */
export const totalSeconds = (spans: BeatSpan[]) => (spans.length ? spans.at(-1)!.start + spans.at(-1)!.duration : 0);

/** Playback rate at `sec`: a QTE's or Choice's time scale inside its window (slowest wins where windows overlap), else 1. */
export function qteTimeScaleAt(scene: Scene, spans: BeatSpan[], sec: number): number {
  let rate = 1;
  for (const q of [...(scene.game?.qtes ?? []), ...(scene.game?.choices ?? [])]) {
    const start = spans.find((s) => s.id === q.beatId)?.start;
    if (start === undefined) continue;
    const from = start + q.at;
    if (sec >= from && sec < from + q.windowSeconds) rate = Math.min(rate, q.timeScale);
  }
  return rate;
}

/** Continuous beat time (0 = first beat, 1.5 = halfway from the second to the third) at `sec`. */
export function beatTimeAt(spans: BeatSpan[], sec: number): number {
  for (let i = 0; i < spans.length - 1; i++) {
    const a = spans[i]!.start;
    const b = spans[i + 1]!.start;
    if (sec < b) return b > a ? i + Math.max(0, sec - a) / (b - a) : i;
  }
  return Math.max(0, spans.length - 1);
}

/** Seconds at continuous beat time `t` (the start of the beat for whole numbers). */
export function secondsAt(spans: BeatSpan[], t: number): number {
  if (spans.length === 0) return 0;
  const i = Math.min(Math.max(0, Math.floor(t)), spans.length - 1);
  const a = spans[i]!.start;
  const b = spans[i + 1]?.start;
  return b === undefined ? a : a + (t - i) * (b - a);
}

/**
 * New duration for a beat (dragging its end on the timeline), rounded to 0.1 s. Later beats with a typed start
 * shift by the same amount, so nothing overlaps; later beats without one follow on by themselves.
 */
export function setBeatDuration(scene: Scene, id: Id, seconds: number): Scene {
  const spans = beatSpans(scene);
  const span = spans.find((s) => s.id === id);
  if (!span) return scene;
  const duration = Math.max(MIN_BEAT_SECONDS, Math.round(seconds * 10) / 10);
  const delta = duration - span.duration;
  if (Math.abs(delta) < 1e-9) return scene;
  let s = setBeatTiming(scene, id, { duration });
  for (const later of spans.filter((x) => x.start > span.start)) {
    const typed = scene.beats.find((b) => b.id === later.id)?.start;
    if (typed !== undefined) s = setBeatTiming(s, later.id, { start: Math.round((typed + delta) * 10) / 10 });
  }
  return s;
}

/**
 * New start for a beat (dragging its left edge on the timeline), rounded to 0.1 s and never before the beat in
 * front of it. Later beats with a typed start move with it. The beat in front keeps a typed length (a gap or an
 * overlap opens); without one it stretches or shrinks up to the new start.
 */
export function setBeatStart(scene: Scene, id: Id, seconds: number): Scene {
  const spans = beatSpans(scene);
  const k = spans.findIndex((s) => s.id === id);
  if (k < 0) return scene;
  const span = spans[k]!;
  const min = k > 0 ? spans[k - 1]!.start + MIN_BEAT_SECONDS : 0;
  const start = Math.max(min, Math.round(seconds * 10) / 10);
  const delta = start - span.start;
  if (Math.abs(delta) < 1e-9) return scene;
  let s = setBeatTiming(scene, id, { start });
  for (const later of spans.slice(k + 1)) {
    const typed = scene.beats.find((b) => b.id === later.id)?.start;
    if (typed !== undefined) s = setBeatTiming(s, later.id, { start: Math.round((typed + delta) * 10) / 10 });
  }
  return s;
}

/**
 * Scene times of a GIF's frames: from the start of beat `fromId` to the end of beat `toId` (either order),
 * `fps` frames per GIF second, `speed` scene seconds per GIF second. Unknown beats: the whole scene.
 */
export function gifFrameTimes(spans: BeatSpan[], fromId: Id, toId: Id, speed: number, fps: number): number[] {
  const a = spans.findIndex((s) => s.id === fromId);
  const b = spans.findIndex((s) => s.id === toId);
  const [first, last] = a < 0 || b < 0 ? [spans[0], spans[spans.length - 1]] : [spans[Math.min(a, b)], spans[Math.max(a, b)]];
  if (!first || !last) return [0];
  const start = first.start;
  const end = last.start + last.duration;
  const count = Math.max(1, Math.round(((end - start) * fps) / speed) + 1);
  return Array.from({ length: count }, (_, i) => Math.min(start + (i * speed) / fps, end));
}
