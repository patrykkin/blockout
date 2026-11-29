/**
 * 500-object frame-rate check (CLAUDE.md speed target: 500 objects at 60 fps).
 * Start it with `#bench` in the address (browser) or build with VITE_BENCH=1 (desktop, where the address is fixed).
 * It loads a stress scene, moves one actor every frame for 10 s and shows fps + p95 frame time in the top bar.
 */
import type { Scene } from '../model/types';
import { addActor } from '../model/actors';
import { addCamera } from '../model/camera';
import { addProp } from '../model/props';
import { addLight } from '../model/lights';
import { addWall } from '../model/walls';
import { setTransform } from '../model/scene';
import { useSceneStore } from '../store/sceneStore';

export const BENCH_COUNTS = { actors: 150, cameras: 100, props: 150, lights: 50, walls: 50 };

/** The base scene plus 500 objects spread over a 30 × 20 m set; every camera is aimed at an actor (frustums are the hot path). */
export function buildBenchScene(base: Scene): Scene {
  const level = base.levels[0]!.id;
  const at = (i: number, cols: number, dx: number, dy: number, ox = 0, oy = 0) => ({ x: ox + (i % cols) * dx, y: oy + Math.floor(i / cols) * dy });
  let s = base;
  for (let i = 0; i < BENCH_COUNTS.actors; i++) s = addActor(s, `bA${i}`, at(i, 15, 2, 2), level);
  for (let i = 0; i < BENCH_COUNTS.cameras; i++) s = addCamera(s, `bC${i}`, at(i, 10, 3, 2, 1, 1), level, { kind: 'actor', id: `bA${(i * 7) % BENCH_COUNTS.actors}` });
  for (let i = 0; i < BENCH_COUNTS.props; i++) s = addProp(s, `bP${i}`, at(i, 15, 2, 2, 0.5, 0.5), level, i % 3 === 0);
  for (let i = 0; i < BENCH_COUNTS.lights; i++) s = addLight(s, `bL${i}`, at(i, 10, 3, 4, 1.5, 0.2), level);
  for (let i = 0; i < BENCH_COUNTS.walls; i++) {
    const p = at(i, 10, 3, 4, 0, 1.8);
    s = addWall(s, `bW${i}`, level, [p, { x: p.x + 1.5, y: p.y }]);
  }
  return s;
}

/** Frames per second and 95th-percentile frame time (ms) from rAF timestamps. */
export function frameStats(times: number[]): { fps: number; p95: number } {
  const d = times.slice(1).map((t, i) => t - times[i]!).sort((a, b) => a - b);
  if (d.length === 0) return { fps: 0, p95: 0 };
  const total = times[times.length - 1]! - times[0]!;
  return { fps: (d.length * 1000) / total, p95: d[Math.min(d.length - 1, Math.floor(d.length * 0.95))]! };
}

/** `mover`: the actor moved every frame (bA0 has one camera aimed at it; bA149 has none). */
export function runBench(mover = 'bA0', seconds = 10) {
  const store = useSceneStore.getState();
  const scene = buildBenchScene(store.history.present);
  store.load(scene, 'BENCH_500.blk');
  const objects = scene.actors.length + scene.cameras.length + scene.props.length + scene.lights.length + scene.environment.length;
  store.setNotice(`Bench: ${objects} objects, warming up…`);
  const times: number[] = [];
  let start = 0;
  const frame = (t: number) => {
    if (!start) start = t;
    times.push(t);
    const a = (t - start) / 1000;
    useSceneStore.getState().apply((s) => setTransform(s, mover, { pos: { x: 3 + 2 * Math.cos(a), y: 3 + 2 * Math.sin(a) } }));
    if (t - start < seconds * 1000) requestAnimationFrame(frame);
    else {
      const { fps, p95 } = frameStats(times);
      const msg = `Bench: ${objects} objects · moving ${mover} · ${fps.toFixed(1)} fps · p95 ${p95.toFixed(1)} ms · ${navigator.userAgent.match(/(Edg|Chrome|Safari)\/[\d.]+/)?.[0] ?? ''}`;
      console.info(msg);
      document.title = msg; // readable from outside (window title) when measuring without devtools
      // shortcut: the full-width error banner, because a full top bar squeezes the notice to nothing; give the bench its own banner if it is used often.
      useSceneStore.getState().setError(msg);
    }
  };
  setTimeout(() => requestAnimationFrame(frame), 1500); // let the first render and fonts settle
}

/**
 * `#bench=bA149;hide=.dof-band` → move bA149 with the DOF bands hidden; `css=<rules>` adds any style (to find what costs frame time).
 * `hide` / `css` are read only where `styles` is true: a link to the hosted page must not be able to restyle the app.
 */
export function benchOptions(hash: string, styles: boolean): { mover: string | undefined; style: string } {
  // Split first, decode after: a `;` inside a css rule is written %3B and stays in its option.
  const [mover, ...opts] = hash.replace(/^#bench=?/, '').split(';').map(decodeURIComponent);
  const hide = opts.find((o) => o.startsWith('hide='))?.slice(5);
  const css = opts.find((o) => o.startsWith('css='))?.slice(4);
  return { mover: mover || undefined, style: styles ? `${hide ? `${hide} { display: none !important; }` : ''}${css ?? ''}` : '' };
}

/** Style options work in the dev server and in a VITE_BENCH=1 build, not in the released app or the hosted page. */
export function benchFromHash(hash: string, styles = import.meta.env.DEV || import.meta.env.VITE_BENCH === '1') {
  const { mover, style } = benchOptions(hash, styles);
  if (style) {
    const el = document.createElement('style');
    el.textContent = style;
    document.head.append(el);
  }
  runBench(mover);
}
