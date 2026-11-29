/**
 * Naming templates built from the project hierarchy.
 * "{act}_{level}_{sublevel}_{quest}_{cin}_{shot}" + values → "A02_L03_SL01_Q12_CIN010_SH020"
 */
import type { HierarchyLevel } from './types';

export function formatName(
  template: string,
  levels: HierarchyLevel[],
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_m, key: string) => {
    const raw = values[key];
    if (raw === undefined || raw === '') return '';
    const def = levels.find((l) => l.key === key);
    let v = String(raw);
    if (typeof raw === 'number' && def?.pad) v = v.padStart(def.pad, '0');
    return (def?.prefix ?? '') + v;
  });
}

/** Setup letters without the scene number: 0 → A, 25 → Z, 26 → AA. */
export function setupLetters(index: number): string {
  let n = index;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/** Setup labels within a scene: 1A, 1B, … 1Z, 1AA … */
export function setupLabel(sceneNumber: number | string, index: number): string {
  return `${sceneNumber}${setupLetters(index)}`;
}
