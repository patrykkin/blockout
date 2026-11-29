import { describe, expect, it } from 'vitest';
import { inlineFontRule } from './inlineFonts';

describe('inlineFontRule', () => {
  const rule = '@font-face { font-family: "IBM Plex Mono"; src: url("/assets/IBMPlexMono-400-latin.woff2") format("woff2"); }';
  const toData = async (url: string) => `data:font/woff2;base64,${url.length}`;

  it('swaps the font file url for a data url, so an SVG drawn as an image can use it', async () => {
    expect(await inlineFontRule(rule, ['IBM Plex Mono'], toData)).toBe(
      '@font-face { font-family: "IBM Plex Mono"; src: url("data:font/woff2;base64,35") format("woff2"); }',
    );
  });

  it('leaves other fonts and other rules alone (each inlined font slows every GIF frame)', async () => {
    expect(await inlineFontRule(rule, ['Anton'], toData)).toBe(rule);
    expect(await inlineFontRule('.plan .label { fill: red; }', ['IBM Plex Mono'], toData)).toBe('.plan .label { fill: red; }');
  });

  it('keeps the rule as it was when the file cannot be read', async () => {
    expect(await inlineFontRule(rule, ['IBM Plex Mono'], async () => { throw new Error('offline'); })).toBe(rule);
  });
});
