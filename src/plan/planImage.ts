import { beatSpans, gifFrameTimes } from '../model/timeline';
import { useSceneStore } from '../store/sceneStore';
import { GifWriter, makePalette } from '../ui/gif';
import { planPlayback } from './Plan';
import { planSnapshot } from './snapshot';
import { fileAsDataUrl, inlineFontRule } from '../ui/inlineFonts';

/** Still images: wide enough to print; GIF: small enough to mail or drop in a chat. */
const STILL_W = 2000;
export const GIF_SIZES = [600, 800, 1200]; // px wide
const GIF_FPS = 10;

/** Fonts the plan draws with (labels: mono; notes: sans), put inline so the image matches the screen. */
const PLAN_FONTS = ['IBM Plex Mono', 'IBM Plex Sans'];

/** The app's stylesheet rules, so the copy draws like the plan on screen (an SVG drawn as an image sees no page CSS). */
async function pageCss(): Promise<string> {
  const rules = [...document.styleSheets].flatMap((s) => {
    try {
      return [...s.cssRules].map((r) => r.cssText);
    } catch {
      return []; // a stylesheet from another origin can't be read
    }
  });
  return (await Promise.all(rules.map((r) => inlineFontRule(r, PLAN_FONTS, fileAsDataUrl)))).join('\n');
}

const nextFrame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));

/** Draw the plan as it is on screen now onto a canvas `width` px wide, on the plan background. */
async function drawPlan(width: number, css: string): Promise<CanvasRenderingContext2D> {
  const markup = planSnapshot();
  if (!markup) throw new Error('No overhead on screen to export');
  const box = document.createElement('div');
  box.innerHTML = markup;
  const el = box.firstElementChild as SVGSVGElement;
  const [, , w, h] = el.getAttribute('viewBox')!.split(' ').map(Number);
  const height = Math.round((width * h!) / w!);
  el.setAttribute('width', `${width}`);
  el.setAttribute('height', `${height}`);
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = css;
  el.prepend(style);
  const svg = new XMLSerializer().serializeToString(el); // adds xmlns and escapes, so the image parser accepts it
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await img.decode();
  } finally {
    URL.revokeObjectURL(img.src);
  }
  const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#0b0c0e';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return ctx;
}

/** The plan as on screen (current beat), as PNG or JPG bytes. */
export async function planStill(type: 'image/png' | 'image/jpeg'): Promise<Blob> {
  const ctx = await drawPlan(STILL_W, await pageCss());
  return new Promise((ok, fail) => ctx.canvas.toBlob((b) => (b ? ok(b) : fail(new Error('The browser could not encode the image'))), type, 0.92));
}

export interface GifOptions {
  /** First and last beat played (ids; either order). */
  fromId: string;
  toId: string;
  /** Scene seconds per GIF second (2 = twice as fast). */
  speed: number;
  /** Width in px. */
  width: number;
}

/** The plan playing through the picked beats at their rhythm (times `speed`), as an animated GIF. `progress` gets frames done / total. */
export async function planGif(opts: GifOptions, progress: (done: number, total: number) => void): Promise<Uint8Array> {
  const seek = planPlayback.seek;
  if (!seek) throw new Error('No overhead on screen to export');
  const store = useSceneStore.getState();
  const beatBefore = store.activeBeatId;
  const times = gifFrameTimes(beatSpans(store.history.present), opts.fromId, opts.toId, opts.speed, GIF_FPS);
  const count = times.length;
  const GIF_W = opts.width;
  const css = await pageCss();
  const at = async (i: number) => {
    seek(times[i]!);
    await nextFrame();
    return drawPlan(GIF_W, css);
  };
  try {
    // Palette from the start, middle and end: the plan's colours don't change while it plays, only where they are.
    const samples: Uint8ClampedArray[] = [];
    let height = 0;
    for (const i of [0, count >> 1, count - 1]) {
      const ctx = await at(i); // one at a time: each frame moves the shared playhead
      height = ctx.canvas.height;
      samples.push(ctx.getImageData(0, 0, GIF_W, height).data);
    }
    const gif = new GifWriter(GIF_W, height, makePalette(samples), Math.round(100 / GIF_FPS));
    for (let i = 0; i < count; i++) {
      gif.frame((await at(i)).getImageData(0, 0, GIF_W, height).data);
      progress(i + 1, count);
    }
    return gif.end();
  } finally {
    seek(null);
    useSceneStore.getState().setActiveBeat(beatBefore);
  }
}
