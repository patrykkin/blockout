import { useCallback, useState } from 'react';
import { useDismiss } from './ContextMenu';

export interface ViewItem {
  label: string;
  on: boolean;
  set: (on: boolean) => void;
  title: string;
}

/** "View ▾" on the plan: drawing and navigation switches in one small menu instead of a row of chips. */
export function ViewMenu({ items }: { items: ViewItem[] }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const onCount = items.filter((i) => i.on).length;
  return (
    <span className="menu-anchor menu">
      <button type="button" className="beat view-button" aria-haspopup="menu" aria-expanded={open} aria-label="Overhead view" title="What the overhead draws, and how the mouse wheel works" onClick={() => setOpen(!open)}>
        View <span className="muted mono">{onCount}/{items.length}</span> ▾
      </button>
      {open && <ViewList items={items} onClose={close} />}
    </span>
  );
}

function ViewList({ items, onClose }: { items: ViewItem[]; onClose: () => void }) {
  useDismiss(onClose);
  return (
    <div className="menu view-menu" role="menu" aria-label="View options">
      {items.map((i) => (
        <label key={i.label} className="check menu-check" title={i.title}>
          <input type="checkbox" role="menuitemcheckbox" checked={i.on} onChange={(e) => i.set(e.target.checked)} />
          {i.label}
        </label>
      ))}
    </div>
  );
}
