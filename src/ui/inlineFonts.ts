/**
 * An @font-face rule (cssText) with its font file put inline as a data URL, when it is one of `families`.
 * An SVG drawn as an image loads no files, so the plan image export would fall back to another font.
 * Anything else, or a file that can't be read, comes back unchanged.
 */
export async function inlineFontRule(css: string, families: string[], toData: (url: string) => Promise<string>): Promise<string> {
  if (!css.startsWith('@font-face')) return css;
  const family = /font-family:\s*["']?([^;"']+)/.exec(css)?.[1]?.trim();
  if (!family || !families.includes(family)) return css;
  const url = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(css)?.[1];
  if (!url || url.startsWith('data:')) return css;
  try {
    return css.replace(url, await toData(url));
  } catch {
    return css; // the image keeps a fallback font rather than failing
  }
}

/** A same-origin file as a data URL (fonts bundled with the app). */
export async function fileAsDataUrl(url: string): Promise<string> {
  const res = await fetch(new URL(url, document.baseURI));
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const blob = await res.blob();
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });
}
