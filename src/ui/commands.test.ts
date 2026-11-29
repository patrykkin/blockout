import { describe, expect, it } from 'vitest';
import { COMMANDS, commandForKey, keyFromEvent, keyOf, matchesKey, rebind, searchCommands, shortcutOf } from './commands';

const press = (key: string, mods: { meta?: boolean; ctrl?: boolean; shift?: boolean } = {}) => ({ key, metaKey: !!mods.meta, ctrlKey: !!mods.ctrl, shiftKey: !!mods.shift });

describe('command registry', () => {
  it('has unique ids and no shortcut used twice in the same mode', () => {
    expect(new Set(COMMANDS.map((c) => c.id)).size).toBe(COMMANDS.length);
    const keys = COMMANDS.flatMap((c) => [c.key, ...(c.also ?? [])].filter(Boolean).map((k) => `${c.game ? 'g' : 'f'}:${k}`));
    const film = keys.filter((k) => k.startsWith('f:')).map((k) => k.slice(2));
    const game = keys.filter((k) => k.startsWith('g:')).map((k) => k.slice(2));
    expect(new Set(film).size).toBe(film.length);
    expect(game.filter((k) => film.includes(k))).toEqual([]);
  });

  it('matches single keys, ⌘ (or Ctrl) and ⇧⌘ shortcuts', () => {
    expect(matchesKey(press('g'), 'G')).toBe(true);
    expect(matchesKey(press('G', { shift: true }), 'G')).toBe(true);
    expect(matchesKey(press('g', { meta: true }), 'G')).toBe(false);
    expect(matchesKey(press('z', { ctrl: true }), '⌘Z')).toBe(true);
    expect(matchesKey(press('z', { meta: true, shift: true }), '⌘Z')).toBe(false);
    expect(matchesKey(press('S', { meta: true, shift: true }), '⇧⌘S')).toBe(true);
    expect(matchesKey(press('Delete'), 'Del')).toBe(true);
  });

  it('finds the command for a key; game tools only in Game mode', () => {
    expect(commandForKey(press('l'), false)?.id).toBe('tool.light');
    expect(commandForKey(press('q'), false)).toBeUndefined();
    expect(commandForKey(press('q'), true)?.id).toBe('tool.qte');
    expect(commandForKey(press('y', { ctrl: true }), false)?.id).toBe('redo');
    expect(commandForKey(press('Backspace'), false)?.id).toBe('delete');
    expect(keyOf('face')).toBe('F');
  });

  it('turns a key press into a shortcut, ignoring a lone modifier', () => {
    expect(keyFromEvent(press('g'))).toBe('G');
    expect(keyFromEvent(press('G', { shift: true }))).toBe('G');
    expect(keyFromEvent(press('s', { meta: true, shift: true }))).toBe('⇧⌘S');
    expect(keyFromEvent(press('Delete'))).toBe('Del');
    expect(keyFromEvent(press('Shift', { shift: true }))).toBeUndefined();
  });

  it('rebinds, refuses a taken / reserved / lens key naming why, and drops a key set back to its default', () => {
    const face = COMMANDS.find((c) => c.id === 'face')!;
    const r = rebind({}, 'face', 'B');
    expect('map' in r && shortcutOf(face, r.map)).toBe('B');
    expect(rebind({}, 'face', 'G')).toEqual({ error: 'G is already Coverage preset (Selection). Change that one first.' });
    expect(rebind({}, 'face', 'Space')).toHaveProperty('error');
    expect(rebind({}, 'face', '3')).toHaveProperty('error');
    expect(rebind({}, 'lens.1', 'B')).toHaveProperty('error');
    expect(rebind({}, 'face', 'Backspace')).toHaveProperty('error'); // Delete's second key
    // Freed by a rebind: G moves off Coverage, then Face can take it.
    const freed = rebind({}, 'coverage', 'K');
    expect('map' in freed && rebind(freed.map, 'face', 'G')).toEqual({ map: { coverage: 'K', face: 'G' } });
    expect(rebind({ face: 'B' }, 'face', 'F')).toEqual({ map: {} });
  });

  it('searches every word in group and label', () => {
    expect(searchCommands(COMMANDS, 'face').map((c) => c.id)).toEqual(['face']);
    expect(searchCommands(COMMANDS, 'file sav').map((c) => c.id)).toEqual(['save', 'saveAs', 'autosave']);
    expect(searchCommands(COMMANDS, '').length).toBe(COMMANDS.length);
  });

  it('every top bar button is in the command search under its own name', () => {
    for (const q of ['tour', 'autosave', 'project panel', 'inspector', 'shots', 'shot list', 'focus mode', 'command search', 'film mode', 'game mode']) {
      expect(searchCommands(COMMANDS, q).length, q).toBeGreaterThan(0);
    }
    expect(searchCommands(COMMANDS, 'shots').map((c) => c.id)).toEqual(['shotList']);
  });
});
