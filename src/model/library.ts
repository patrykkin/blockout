/**
 * Project library: one folder holding every project (Harbour/, …), and where scene files go inside a project.
 */
import type { Project, Scene } from './types';
import { levelValue, sceneFileName } from './project';

/** Hierarchy levels that stand for one scene file; a game cinematic plays that part. */
const SCENE_LEVELS = ['scene', 'sc', 'cin'];

/**
 * Folder of a scene file inside its project: the hierarchy levels above the scene that it has values for,
 * e.g. A01_SQ010 for act 1, sequence 10. Empty = the project's top folder.
 */
export function sceneFolder(project: Project, path: Scene['path']): string {
  const i = project.hierarchy.findIndex((l) => SCENE_LEVELS.includes(l.key));
  return project.hierarchy
    .slice(0, Math.max(i, 0))
    .filter((l) => path[l.key] !== undefined && path[l.key] !== '')
    .map((l) => levelValue(l, path[l.key]!))
    .join('_');
}

/**
 * Where a scene file goes after its act / sequence / scene changed: the folder for the new path, and a new name when
 * the old one came from the naming template (A01_SQ010_SC010.blk, or a -2 duplicate). A name picked by hand stays.
 * `taken` = every other scene file in the project, so the new name never collides.
 */
export function refiledPath(project: Project, file: string, before: Scene, after: Scene, taken: string[]): string {
  const folder = sceneFolder(project, after.path);
  const name = file.split('/').pop()!;
  const oldBase = sceneFileName(project, before, []).replace(/\.blk$/, '');
  const fromTemplate = name === `${oldBase}.blk` || (name.startsWith(`${oldBase}-`) && /^-\d+\.blk$/.test(name.slice(oldBase.length)));
  const inFolder = taken.filter((f) => f.split('/').slice(0, -1).join('/') === folder).map((f) => f.split('/').pop()!);
  const newName = fromTemplate ? sceneFileName(project, after, inFolder) : name;
  return folder ? `${folder}/${newName}` : newName;
}

/** Scene files that are not in the folder their path asks for (e.g. an old project with every scene in its top folder). */
export function unfiledScenes<T extends { file: string; scene: Scene }>(project: Project, scenes: T[]): T[] {
  return scenes.filter((e) => e.file.split('/').slice(0, -1).join('/') !== sceneFolder(project, e.scene.path));
}
