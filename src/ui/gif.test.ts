import { describe, expect, it } from 'vitest';
import { GifWriter, lzw, makePalette } from './gif';

/** Reference LZW decoder (GIF flavour, min code size 8) to check the encoder. */
function unlzw(data: number[], count: number): number[] {
  const out: number[] = [];
  let dict: number[][] = [];
  const reset = () => {
    dict = Array.from({ length: 258 }, (_, i) => [i]);
  };
  reset();
  let size = 9;
  let pos = 0;
  const read = () => {
    let code = 0;
    for (let i = 0; i < size; i++, pos++) code |= ((data[pos >> 3]! >> (pos & 7)) & 1) << i;
    return code;
  };
  let prev: number[] | null = null;
  while (out.length < count) {
    const code = read();
    if (code === 256) {
      reset();
      size = 9;
      prev = null;
      continue;
    }
    if (code === 257) break;
    const entry: number[] = code < dict.length ? dict[code]! : [...prev!, prev![0]!];
    out.push(...entry);
    if (prev && dict.length < 4096) dict.push([...prev, entry[0]!]);
    if (dict.length === 1 << size && size < 12) size++;
    prev = entry;
  }
  return out;
}

describe('gif', () => {
  it('lzw round-trips runs, noise and a dictionary reset', () => {
    const runs = Array.from({ length: 5000 }, (_, i) => (i < 2500 ? 3 : 200));
    let seed = 7;
    const noise = Array.from({ length: 20000 }, () => (seed = (seed * 1103515245 + 12345) % 2147483648) % 256);
    for (const px of [runs, noise, [5]]) expect(unlzw(lzw(Uint8Array.from(px)), px.length)).toEqual(px);
  });

  it('palette keeps the colours a flat drawing uses', () => {
    const rgba = Uint8ClampedArray.from([11, 12, 14, 255, 233, 162, 59, 255, 108, 196, 212, 255, 11, 12, 14, 255]);
    const p = makePalette([rgba]);
    expect([...p.index(rgba)].map((i) => [...p.colors.slice(i * 3, i * 3 + 3)])).toEqual([
      [8, 8, 8],
      [232, 160, 56],
      [104, 192, 208],
      [8, 8, 8],
    ]);
  });

  it('writes a looping GIF89a with one image block per frame', () => {
    const rgba = new Uint8ClampedArray(2 * 2 * 4).fill(255);
    const g = new GifWriter(2, 2, makePalette([rgba]), 10);
    g.frame(rgba);
    g.frame(rgba);
    const bytes = g.end();
    expect(String.fromCharCode(...bytes.slice(0, 6))).toBe('GIF89a');
    expect(String.fromCharCode(...bytes.slice(6 + 7 + 768 + 3, 6 + 7 + 768 + 3 + 11))).toBe('NETSCAPE2.0');
    expect(bytes.filter((b, i) => b === 0x2c && bytes[i - 1] === 0 && bytes[i - 8] === 0x21).length).toBe(2);
    expect(bytes.at(-1)).toBe(0x3b);
  });
});
