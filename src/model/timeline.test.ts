import { describe, expect, it } from 'vitest';
import { beatSpans, beatTimeAt, DEFAULT_BEAT_SECONDS, gifFrameTimes, qteTimeScaleAt, secondsAt, setBeatDuration, setBeatStart, totalSeconds } from './timeline';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;
const timed = (beats: Array<{ start?: number; duration?: number }>): Scene => ({
  ...scene,
  beats: beats.map((b, i) => ({ id: `b${i + 1}`, index: i + 1, label: '', ...b })),
});

describe('beat timeline', () => {
  it('fills in missing timing: defaults, typed durations, starts taken from the next beat', () => {
    expect(beatSpans(timed([{}, {}])).map((s) => [s.start, s.duration])).toEqual([
      [0, DEFAULT_BEAT_SECONDS],
      [DEFAULT_BEAT_SECONDS, DEFAULT_BEAT_SECONDS],
    ]);
    expect(beatSpans(timed([{ duration: 4 }, { start: 10 }, {}])).map((s) => [s.start, s.duration])).toEqual([
      [0, 4],
      [10, DEFAULT_BEAT_SECONDS],
      [11.5, DEFAULT_BEAT_SECONDS],
    ]);
    expect(beatSpans(timed([{}, { start: 6 }])).map((s) => s.duration)).toEqual([6, DEFAULT_BEAT_SECONDS]); // runs up to the next start
    expect(totalSeconds(beatSpans(timed([{ duration: 2 }, { duration: 3 }])))).toBe(5);
  });

  it('maps seconds to beat time and back; the last beat holds', () => {
    const spans = beatSpans(timed([{ duration: 2 }, { duration: 4 }, { duration: 1 }]));
    expect(beatTimeAt(spans, 0)).toBe(0);
    expect(beatTimeAt(spans, 1)).toBe(0.5);
    expect(beatTimeAt(spans, 4)).toBe(1.5);
    expect(beatTimeAt(spans, 6.5)).toBe(2);
    expect(secondsAt(spans, 1.5)).toBe(4);
    expect(secondsAt(spans, 2)).toBe(6);
    expect(beatTimeAt(spans, secondsAt(spans, 0.25))).toBeCloseTo(0.25);
  });

  it('dragging a beat end sets its duration and shifts later typed starts', () => {
    const s = setBeatDuration(timed([{ duration: 2 }, { start: 2, duration: 3 }, {}]), 'b1', 3.04);
    expect(s.beats.map((b) => [b.start, b.duration])).toEqual([
      [undefined, 3],
      [3, 3],
      [undefined, undefined],
    ]);
    expect(setBeatDuration(timed([{}]), 'b1', 0)).toMatchObject({ beats: [{ duration: 0.2 }] });
  });

  it('dragging a beat start moves it and later typed starts; a typed length in front leaves a gap, an untyped one stretches', () => {
    const gap = setBeatStart(timed([{ duration: 2 }, {}, { start: 4 }]), 'b2', 2.96);
    expect(gap.beats.map((b) => b.start)).toEqual([undefined, 3, 5]);
    expect(beatSpans(gap).map((s) => [s.start, s.duration])).toEqual([[0, 2], [3, 2], [5, DEFAULT_BEAT_SECONDS]]); // gap 2–3 s
    const stretch = setBeatStart(timed([{}, {}]), 'b2', 4);
    expect(beatSpans(stretch).map((s) => [s.start, s.duration])).toEqual([[0, 4], [4, DEFAULT_BEAT_SECONDS]]);
    expect(setBeatStart(timed([{ duration: 2 }, {}]), 'b2', -5).beats[1]!.start).toBe(0.2); // not before the beat in front
  });
});

describe('QTE slow motion in playback', () => {
  const qte = (id: string, beatId: string, at: number, windowSeconds: number, timeScale: number) => ({
    id, beatId, at, windowSeconds, timeScale, input: { mode: 'press' as const }, success: {}, failure: {},
  });
  const s: Scene = {
    ...timed([{ duration: 2 }, { duration: 4 }]),
    game: { qtes: [qte('q1', 'b2', 1, 1, 0.5), qte('q2', 'b2', 1.5, 1, 0.25), qte('q3', 'b1', 0, 1, 1)] } as unknown as Scene['game'], // only QTEs matter here
  };
  const spans = beatSpans(s);
  it('runs real time outside QTE windows, slower inside; the slowest overlapping window wins', () => {
    expect(qteTimeScaleAt(s, spans, 0.5)).toBe(1); // q3 is real time
    expect(qteTimeScaleAt(s, spans, 2.9)).toBe(1);
    expect(qteTimeScaleAt(s, spans, 3)).toBe(0.5); // b2 starts at 2, q1 at 1 s in
    expect(qteTimeScaleAt(s, spans, 3.6)).toBe(0.25);
    expect(qteTimeScaleAt(s, spans, 4.5)).toBe(1); // q2 ends at 4.5
    expect(qteTimeScaleAt({ ...s, game: undefined }, spans, 3)).toBe(1);
  });
});

describe('gifFrameTimes', () => {
  const spans = [
    { id: 'b1', index: 1, label: 'In', start: 0, duration: 2 },
    { id: 'b2', index: 2, label: 'Talk', start: 2, duration: 1 },
    { id: 'b3', index: 3, label: 'Out', start: 3, duration: 2 },
  ];

  it('every scene second from the first beat\'s start to the last beat\'s end, at the frame rate', () => {
    expect(gifFrameTimes(spans, 'b2', 'b2', 1, 2)).toEqual([2, 2.5, 3]);
  });

  it('a faster GIF covers more scene time per frame; the range may be picked backwards', () => {
    expect(gifFrameTimes(spans, 'b3', 'b2', 2, 2)).toEqual([2, 3, 4, 5]);
  });

  it('unknown beats fall back to the whole scene', () => {
    expect(gifFrameTimes(spans, 'x', 'y', 1, 1)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
