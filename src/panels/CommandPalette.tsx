import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { searchCommands, shortcutOf, showKey, type Command } from '../ui/commands';

/** A command as the palette lists it; `blocked` = why it can't run now (shown, not runnable). */
export type PaletteItem = Command & { blocked?: string };

/** ⌘K: type a few letters of a command, ↑ ↓ to pick, Enter to run. */
export function CommandPalette({ items, onRun, onClose }: { items: PaletteItem[]; onRun: (id: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  // Native modal: focus trap, Esc to close and the backdrop come with <dialog>.
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const found = searchCommands(items, query) as PaletteItem[];
  const pick = found[Math.min(at, found.length - 1)];
  const run = (c: PaletteItem | undefined) => {
    if (!c || c.blocked) return;
    onClose(); // closed first, so a command that opens a dialog (Export) gets the keyboard
    onRun(c.id);
  };
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt((i) => Math.max(0, Math.min(found.length - 1, Math.min(i, found.length - 1) + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(pick);
    }
  };
  return (
    <dialog ref={ref} className="export-dialog palette" onClose={onClose} aria-label="Command search">
      <input
        type="search"
        autoFocus
        role="combobox"
        aria-expanded
        aria-controls="palette-list"
        aria-activedescendant={pick ? `cmd-${pick.id}` : undefined}
        placeholder="Search commands: lens 50, face, add QTE, export…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={key}
      />
      <ul id="palette-list" role="listbox" aria-label="Commands">
        {found.map((c) => (
          <li
            key={c.id}
            id={`cmd-${c.id}`}
            role="option"
            aria-selected={c === pick}
            aria-disabled={!!c.blocked}
            className={c.blocked ? 'blocked' : undefined}
            title={c.blocked ?? c.hint}
            onPointerEnter={() => setAt(found.indexOf(c))}
            onClick={() => run(c)}
          >
            <span className="label">{c.group}</span>
            <span>{c.label}</span>
            <span className="muted">{c.blocked ?? ''}</span>
            {shortcutOf(c) && <kbd>{showKey(shortcutOf(c)!)}</kbd>}
          </li>
        ))}
        {found.length === 0 && <li className="muted">No command matches "{query}"</li>}
      </ul>
    </dialog>
  );
}
