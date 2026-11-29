/**
 * Minimal animated GIF writer for the plan export: one global 256-colour palette, LZW, looping.
 * Written here instead of adding a dependency; the plan is flat colour, so a popularity palette is enough.
 */

export interface Palette {
  /** 256 × RGB. */
  colors: Uint8Array;
  /** RGBA pixels → palette indices. */
  index(rgba: Uint8ClampedArray): Uint8Array;
}

/** 5 bits a channel: close shades share a slot, so 256 slots cover a whole plan. */
const bin = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

/** The 256 most used colours of the sample frames; any other colour maps to the nearest of them. */
export function makePalette(samples: Uint8ClampedArray[]): Palette {
  const counts = new Map<number, number>();
  for (const px of samples) for (let i = 0; i < px.length; i += 4) counts.set(bin(px[i]!, px[i + 1]!, px[i + 2]!), (counts.get(bin(px[i]!, px[i + 1]!, px[i + 2]!)) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 256).map(([k]) => k);
  const colors = new Uint8Array(768);
  top.forEach((k, i) => colors.set([(k >> 10) << 3, ((k >> 5) & 31) << 3, (k & 31) << 3], i * 3));
  const near = new Map<number, number>(top.map((k, i) => [k, i]));
  const nearest = (k: number) => {
    let best = 0;
    let dist = Infinity;
    const [r, g, b] = [(k >> 10) << 3, ((k >> 5) & 31) << 3, (k & 31) << 3];
    for (let i = 0; i < top.length; i++) {
      const d = (colors[i * 3]! - r) ** 2 + (colors[i * 3 + 1]! - g) ** 2 + (colors[i * 3 + 2]! - b) ** 2;
      if (d < dist) [best, dist] = [i, d];
    }
    near.set(k, best);
    return best;
  };
  return {
    colors,
    index(px) {
      const out = new Uint8Array(px.length / 4);
      for (let i = 0; i < out.length; i++) {
        const k = bin(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!);
        out[i] = near.get(k) ?? nearest(k);
      }
      return out;
    },
  };
}

/** GIF LZW of 8-bit indices (min code size 8), as raw bytes before sub-blocking. */
export function lzw(pixels: Uint8Array): number[] {
  const CLEAR = 256;
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  let size = 9;
  let next = 258;
  const dict = new Map<number, number>();
  const emit = (code: number) => {
    acc |= code << bits;
    bits += size;
    while (bits >= 8) {
      out.push(acc & 255);
      acc >>>= 8;
      bits -= 8;
    }
  };
  emit(CLEAR);
  let prefix = pixels[0] ?? 0;
  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i]!;
    const key = prefix * 256 + k;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
      continue;
    }
    emit(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > 1 << size && size < 12) size++; // the decoder adds its entry one code later
    } else {
      emit(CLEAR);
      dict.clear();
      next = 258;
      size = 9;
    }
    prefix = k;
  }
  emit(prefix);
  emit(257);
  if (bits > 0) out.push(acc & 255);
  return out;
}

/** Frames go in one at a time (a long scene never holds every frame in memory). */
export class GifWriter {
  private chunks: Uint8Array[] = [];

  constructor(
    private width: number,
    private height: number,
    private palette: Palette,
    /** Hundredths of a second per frame. */
    private delay: number,
  ) {
    const b: number[] = [];
    b.push(...[...'GIF89a'].map((c) => c.charCodeAt(0)));
    b.push(width & 255, width >> 8, height & 255, height >> 8, 0xf7, 0, 0); // global colour table, 256 entries
    b.push(...palette.colors);
    b.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0); // loop forever
    this.chunks.push(Uint8Array.from(b));
  }

  frame(rgba: Uint8ClampedArray) {
    const b: number[] = [];
    b.push(0x21, 0xf9, 4, 0, this.delay & 255, this.delay >> 8, 0, 0);
    b.push(0x2c, 0, 0, 0, 0, this.width & 255, this.width >> 8, this.height & 255, this.height >> 8, 0);
    b.push(8);
    const data = lzw(this.palette.index(rgba));
    for (let i = 0; i < data.length; i += 255) {
      const block = data.slice(i, i + 255);
      b.push(block.length, ...block);
    }
    b.push(0);
    this.chunks.push(Uint8Array.from(b));
  }

  end(): Uint8Array {
    const parts = [...this.chunks, Uint8Array.of(0x3b)];
    const out = new Uint8Array(parts.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of parts) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }
}
