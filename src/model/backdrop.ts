import type { Backdrop, Id, Project, Scene, Vec2 } from './types';

export const BACKDROP_DIR = 'backdrops';
/** How see-through a newly picked backdrop is. */
export const BACKDROP_OPACITY = 0.5;

/** Where a picked image is copied to in the project: a safe, unused name in backdrops/, extension kept. */
export function backdropFile(name: string, taken: string[]): string {
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : 'png';
  const base = (dot > 0 ? name.slice(0, dot) : name).replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'backdrop';
  let file = `${BACKDROP_DIR}/${base}.${ext}`;
  for (let n = 2; taken.includes(file); n++) file = `${BACKDROP_DIR}/${base}-${n}.${ext}`;
  return file;
}

/**
 * Set the scale from two plan points whose real distance is known (the ends of the drawing's scale bar).
 * The image grows or shrinks around the first point, so that point stays under the pointer.
 */
export function calibrateBackdrop(b: Backdrop, p1: Vec2, p2: Vec2, realMetres: number): Backdrop {
  const shown = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (shown < 1e-6 || !(realMetres > 0)) return b;
  const f = realMetres / shown;
  return { ...b, metresPerPx: b.metresPerPx * f, x: p1.x + (b.x - p1.x) * f, y: p1.y + (b.y - p1.y) * f };
}

/** Turn the image to `rot` around its centre (the corner it is placed by moves). */
export function rotateBackdrop(b: Backdrop, rot: number): Backdrop {
  const hw = (b.widthPx * b.metresPerPx) / 2;
  const hh = (b.heightPx * b.metresPerPx) / 2;
  const toCentre = (r: number): Vec2 => ({ x: hw * Math.cos(r) - hh * Math.sin(r), y: hw * Math.sin(r) + hh * Math.cos(r) });
  const was = toCentre(b.rot);
  const now = toCentre(rot);
  return { ...b, rot, x: b.x + was.x - now.x, y: b.y + was.y - now.y };
}

export const upsertBackdrop = (p: Project, b: Backdrop): Project => {
  const list = p.backdrops ?? [];
  return { ...p, backdrops: list.some((x) => x.id === b.id) ? list.map((x) => (x.id === b.id ? b : x)) : [...list, b] };
};

export const removeBackdrop = (p: Project, id: Id): Project => ({ ...p, backdrops: (p.backdrops ?? []).filter((b) => b.id !== id) });

/** Pick the backdrop a level is drawn over (`null` = none). A new pick keeps the level's opacity if it had one. */
export function setLevelBackdrop(scene: Scene, levelId: Id, id: Id | null, opacity?: number): Scene {
  return {
    ...scene,
    levels: scene.levels.map((l) => {
      if (l.id !== levelId) return l;
      const { backdrop, ...rest } = l;
      return id ? { ...rest, backdrop: { id, opacity: opacity ?? backdrop?.opacity ?? BACKDROP_OPACITY } } : rest;
    }),
  };
}
