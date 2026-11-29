import { describe, expect, it } from 'vitest';
import { BENCH_COUNTS, benchOptions, buildBenchScene, frameStats } from './bench';
import { parseScene, serializeScene } from '../store/blk';
import exampleText from '../../examples/SC14_kitchen-night.blk?raw';

const base = parseScene(exampleText);

describe('bench scene', () => {
  it('adds 500 objects and stays a valid scene', () => {
    const s = buildBenchScene(base);
    const added = s.actors.length - base.actors.length + s.cameras.length - base.cameras.length + s.props.length - base.props.length + s.lights.length - base.lights.length + s.environment.length - base.environment.length;
    expect(added).toBe(Object.values(BENCH_COUNTS).reduce((a, b) => a + b, 0));
    expect(() => parseScene(serializeScene(s))).not.toThrow();
  });
});

describe('frameStats', () => {
  it('reads fps and p95 from frame timestamps', () => {
    // 59 frames of 16 ms and one slow 40 ms frame
    const times = [...Array.from({ length: 60 }, (_, i) => i * 16), 59 * 16 + 40];
    const { fps, p95 } = frameStats(times);
    expect(fps).toBeCloseTo(60.97, 1);
    expect(p95).toBe(16);
    expect(frameStats([])).toEqual({ fps: 0, p95: 0 });
  });
});

describe('benchOptions', () => {
  it('reads the actor to move, and the style options only where styles are allowed', () => {
    expect(benchOptions('#bench', true)).toEqual({ mover: undefined, style: '' });
    expect(benchOptions('#bench=bA149;hide=.dof-band', true)).toEqual({ mover: 'bA149', style: '.dof-band { display: none !important; }' });
    expect(benchOptions('#bench=bA149;css=svg%20%7B%20opacity%3A%200.5%3B%20%7D', true).style).toBe('svg { opacity: 0.5; }');
  });

  it('a link to the hosted page cannot restyle the app', () => {
    expect(benchOptions('#bench=bA149;hide=.dof-band;css=body%7Bdisplay%3Anone%7D', false)).toEqual({ mover: 'bA149', style: '' });
  });
});