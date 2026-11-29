import { ICONS, type IconDef, type IconName } from './icons';
import { TOOL_HINTS } from './hints';
import { GAME_TOOLS } from '../store/sceneStore';
import { loadPref, savePref } from './storedState';

/** Film tools on the rail, in order (Game adds `GAME_TOOLS` from the store after them). */
export const TOOLS: IconName[] = ['select', 'actor', 'camera', 'light', 'path', 'wall', 'stairs', 'prop', 'note'];

/**
 * One thing the user can do, with its name and shortcut defined once: the ⌘K palette, the keyboard,
 * right-click menus and hints all read it from here.
 */
export interface Command {
  id: string;
  label: string;
  group: 'Tool' | 'Selection' | 'Edit' | 'File' | 'View' | 'Mode';
  /** Shortcut as shown: one key ("G", "Del", "1") or ⌘ (Ctrl on Windows) / ⇧ (Shift) plus a key ("⇧⌘S"). */
  key?: string;
  /** Other shortcuts that do the same (not shown). */
  also?: string[];
  /** Game mode only. */
  game?: boolean;
  /** One sentence: what it does. */
  hint?: string;
  /** Other names it is found by in the search (a shorter top bar word). */
  aka?: string[];
}

const tool = (name: IconName, game = false): Command => ({
  id: `tool.${name}`,
  label: ICONS[name].label,
  group: 'Tool',
  key: (ICONS[name] as IconDef).key,
  game,
  hint: TOOL_HINTS[name],
});

export const COMMANDS: Command[] = [
  ...TOOLS.map((t) => tool(t)),
  ...GAME_TOOLS.map((t) => tool(t, true)),
  { id: 'coverage', label: 'Coverage preset', group: 'Selection', key: 'G', hint: 'Cameras around the selected actor or group; again = next preset' },
  { id: 'face', label: 'Face partner', group: 'Selection', key: 'F', hint: 'The selected actor turns to the scene partner' },
  { id: 'rig', label: 'Next rig', group: 'Selection', key: 'R', hint: 'The selected camera goes to the next rig' },
  { id: 'rollTogether', label: 'Roll together', group: 'Selection', hint: 'The selected cameras shoot at once: one setup on A, B, C cam' },
  // Labels say "Lens 1"…"Lens 8"; the palette shows the project's focal length instead.
  ...Array.from({ length: 8 }, (_, i): Command => ({ id: `lens.${i + 1}`, label: `Lens ${i + 1}`, group: 'Selection', key: String(i + 1) })),
  { id: 'delete', label: 'Delete', group: 'Selection', key: 'Del', also: ['Backspace'], hint: 'Delete the selected object' },
  { id: 'deselect', label: 'Deselect', group: 'Selection', key: 'Esc' },
  { id: 'undo', label: 'Undo', group: 'Edit', key: '⌘Z' },
  { id: 'redo', label: 'Redo', group: 'Edit', key: '⇧⌘Z', also: ['⌘Y'] },
  { id: 'copy', label: 'Copy', group: 'Edit', key: '⌘C', hint: 'Copy the selected object' },
  { id: 'paste', label: 'Paste', group: 'Edit', key: '⌘V', hint: 'Paste where the pointer is' },
  { id: 'save', label: 'Save', group: 'File', key: '⌘S' },
  { id: 'saveAs', label: 'Save as…', group: 'File', key: '⇧⌘S' },
  { id: 'open', label: 'Open…', group: 'File', key: '⌘O' },
  { id: 'export', label: 'Export…', group: 'File', hint: 'Shot list, props, cues, focus or game sheet as CSV / XLSX / JSON / PDF' },
  { id: 'autosave', label: 'Autosave', group: 'File', hint: 'Turn saving every minute on or off' },
  { id: 'focusMode', label: 'Focus mode', group: 'View', key: '⌘.', hint: 'Only the overhead: hide the panels' },
  { id: 'palette', label: 'Command search', group: 'View', key: '⌘K' },
  { id: 'projectPanel', label: 'Project panel', group: 'View', hint: 'Show or hide the project panel (left)' },
  { id: 'shotList', label: 'Shot list', group: 'View', hint: 'Show or hide the shot list (bottom)', aka: ['Shots'] },
  { id: 'inspector', label: 'Inspector', group: 'View', hint: 'Show or hide the inspector (right)' },
  { id: 'tour', label: 'Tour', group: 'View', hint: 'A short tour of every part of BLOCKOUT' },
  { id: 'options', label: 'Options…', group: 'View', hint: 'Shortcuts (this computer), new QTE / Choice values (this project), About and licences' },
  { id: 'film', label: 'Film mode', group: 'Mode', hint: 'Cameras, actors, lights, shot list; no game tools' },
  { id: 'game', label: 'Game mode', group: 'Mode', hint: 'Film plus entry / exit, QTEs, choices, branches, zones and the Graph' },
];

const MAC = typeof navigator !== 'undefined' && /Mac|iPad|iPhone/.test(navigator.platform);
/** A shortcut as this platform writes it: ⇧⌘S on a Mac, Shift+Ctrl+S elsewhere. */
export const showKey = (k: string) => (MAC ? k : k.replace('⇧', 'Shift+').replace('⌘', 'Ctrl+'));

/* ---------------- Rebinding (Options → Shortcuts, per machine) ---------------- */

/** Changed shortcuts by command id; a command not in here keeps its built-in key. */
export type Custom = Record<string, string>;
const isCustom = (v: unknown): v is Custom => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((k) => typeof k === 'string');
let custom: Custom = loadPref('shortcuts', isCustom) ?? {};

/** Lens keys 1–8 hold the project's quick lenses; Esc always deselects / cancels. */
export const fixedKey = (c: Command) => c.id.startsWith('lens.') || c.id === 'deselect';
/** Keys the plan and timeline use themselves (play, finish an outline, step the playhead, cancel). */
const RESERVED = ['Esc', ' ', 'Space', 'Enter', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Shift', 'Alt'];

/** A command's shortcut with this machine's changes (`map` for tests). */
export const shortcutOf = (c: Command, map: Custom = custom): string | undefined => map[c.id] ?? c.key;
const keysOf = (c: Command, map: Custom) => [shortcutOf(c, map), ...(map[c.id] ? [] : (c.also ?? []))].filter((k): k is string => !!k);

/** The shortcut a key press would be, e.g. "G", "Del", "⇧⌘S"; undefined while only a modifier is down. */
export function keyFromEvent(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey'>): string | undefined {
  if (['Shift', 'Meta', 'Control', 'Alt', 'CapsLock'].includes(e.key)) return undefined;
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key === 'Delete' ? 'Del' : e.key === 'Escape' ? 'Esc' : e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return `${mod && e.shiftKey ? '⇧' : ''}${mod ? '⌘' : ''}${k}`;
}

/** The map with `id` on `key`, or why not (a key another command already has is refused, naming it). */
export function rebind(map: Custom, id: string, key: string): { map: Custom } | { error: string } {
  const c = COMMANDS.find((x) => x.id === id);
  if (!c || fixedKey(c)) return { error: `${c?.label ?? id} can't be changed.` };
  if (RESERVED.includes(key)) return { error: `${showKey(key)} is kept for the overhead and timeline (play, outlines, cancel). Pick another key.` };
  if (/^[1-8]$/.test(key)) return { error: `${key} is a lens key (1–8). Pick another key.` };
  const other = COMMANDS.find((x) => x.id !== id && keysOf(x, map).some((k) => k.toLowerCase() === key.toLowerCase()));
  if (other) return { error: `${showKey(key)} is already ${other.label} (${other.group}). Change that one first.` };
  const next = { ...map };
  if (key === c.key) delete next[id];
  else next[id] = key;
  return { map: next };
}

/** Rebind on this machine and remember it; returns the reason when refused. */
export function setShortcut(id: string, key: string): string | undefined {
  const r = rebind(custom, id, key);
  if ('error' in r) return r.error;
  custom = r.map;
  savePref('shortcuts', custom);
  return undefined;
}

export function resetShortcuts() {
  custom = {};
  savePref('shortcuts', custom);
}

/** The shortcut shown for a command, if it has one. */
export const keyOf = (id: string) => {
  const c = COMMANDS.find((x) => x.id === id);
  const k = c && shortcutOf(c);
  return k && showKey(k);
};

/** Does a key press match a shortcut like "G", "Del", "⌘Z" or "⇧⌘S"? */
export function matchesKey(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey'>, shortcut: string): boolean {
  const mod = shortcut.includes('⌘');
  const shift = shortcut.includes('⇧');
  const k = shortcut.replace(/[⌘⇧]/g, '');
  const pressed = e.key === 'Delete' ? 'Del' : e.key === 'Escape' ? 'Esc' : e.key === ' ' ? 'Space' : e.key;
  if (mod !== (e.metaKey || e.ctrlKey)) return false;
  // Shift only counts with ⌘; a single key ignores it (Shift+click modifiers live on the plan).
  if (mod && shift !== e.shiftKey) return false;
  return pressed.toLowerCase() === k.toLowerCase();
}

/** The command a key press runs (game commands only in Game mode). */
export function commandForKey(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey'>, game: boolean): Command | undefined {
  return COMMANDS.find((c) => (game || !c.game) && keysOf(c, custom).some((k) => matchesKey(e, k)));
}

/** Commands whose label (or group) holds every word of the query, in registry order. */
export function searchCommands(list: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((c) => words.every((w) => `${c.group} ${c.label} ${c.aka?.join(' ') ?? ''}`.toLowerCase().includes(w)));
}
