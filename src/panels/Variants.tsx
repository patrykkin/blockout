import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useDismiss } from '../plan/ContextMenu';
import { useProjectStore } from '../store/projectStore';
import { useSceneStore } from '../store/sceneStore';
import { failText } from '../store/errors';
import { variantLabel, variantsOf, type Snapshot } from '../model/variants';

/** Top bar: the open scene's variants (A, B…) as a switch, shown once there are two. Project scenes only. */
export function VariantTabs() {
  const { scenes, currentFile, openScene } = useProjectStore();
  const present = useSceneStore((s) => s.history.present);
  if (!currentFile) return null;
  // The open one reads from the editor, so a renamed label shows before saving.
  const list = variantsOf(
    scenes.map((e) => (e.file === currentFile ? { file: e.file, scene: present } : e)),
    present,
  );
  if (list.length < 2) return null;
  return list.map((e) => {
    const label = variantLabel(e.scene);
    return (
      <button key={e.file} type="button" className="btn variant mono" aria-pressed={e.file === currentFile} title={`Variant ${label} · ${e.file}`} onClick={() => e.file !== currentFile && void openScene(e.file)}>
        {label}
      </button>
    );
  });
}

/**
 * Top bar menu for the open scene's variants: duplicate as a new one, rename, compare another on the plan,
 * archive this one. A new variant is made only from here (no one-click copies).
 */
export function VariantMenu({ icon }: { icon: ReactNode }) {
  const { scenes, currentFile, newVariant, compareWith, setCompareWith, archiveVariant } = useProjectStore();
  const { history, apply, ask } = useSceneStore();
  // Where the menu opens (fixed: the top bar scrolls sideways and would clip a dropdown).
  const [open, setOpen] = useState<{ top: number; left: number } | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const present = history.present;
  const others = variantsOf(scenes, present).filter((e) => e.file !== currentFile);
  const label = variantLabel(present);
  const run = (f: () => void) => () => {
    setOpen(null);
    f();
  };
  return (
    <span className="menu-anchor menu">
      <button type="button" className="btn" aria-haspopup="menu" aria-expanded={!!open} title="Variants of this scene: new, rename, compare, archive" onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setOpen(open ? null : { top: r.bottom + 6, left: Math.min(r.left, window.innerWidth - 280) });
        }}>
        {icon}
        <span className="btn-text">{others.length > 0 ? `Variant ${label}` : 'Variants'}</span>
        <span aria-hidden>▾</span>
      </button>
      {open && !currentFile && <NoProject at={open} onClose={close} />}
      {open && currentFile && <VariantMenuList at={open} label={label} others={others} compareWith={compareWith} onClose={close}
        onNew={run(() => void newVariant())}
        onRename={(v) => apply((s) => ({ ...s, variantLabel: v || undefined }))}
        onCompare={(f) => setCompareWith(f)}
        onArchive={run(() => ask({ message: `Move variant ${label} (${currentFile}) to _archive/? It stays on disk and can be moved back.`, yes: 'Archive variant', run: () => void archiveVariant() }))}
      />}
    </span>
  );
}

/** A loose file has no folder to put a variant next to: say how to get one. */
function NoProject({ at, onClose }: { at: { top: number; left: number }; onClose: () => void }) {
  useDismiss(onClose);
  return (
    <div className="menu variant-menu" role="menu" aria-label="Variants" style={at}>
      <p className="menu-note">Variants (A/B) are scene files side by side in a project folder. This scene is a single file.</p>
      <p className="menu-note muted">Project panel → pick a project (or New project), then open the scene from the tree.</p>
    </div>
  );
}

function VariantMenuList(p: { at: { top: number; left: number }; label: string; others: Array<{ file: string; scene: import('../model/types').Scene }>; compareWith: string | null; onClose: () => void; onNew: () => void; onRename: (v: string) => void; onCompare: (file: string | null) => void; onArchive: () => void }) {
  useDismiss(p.onClose);
  return (
    <div className="menu variant-menu" role="menu" aria-label="Variants" style={p.at}>
      <button type="button" role="menuitem" className="menu-item" onClick={p.onNew}>
        Duplicate as new variant
      </button>
      <label className="menu-field">
        <span className="label">Name of this variant</span>
        <input
          key={p.label}
          defaultValue={p.label}
          aria-label="Variant name"
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          onBlur={(e) => e.target.value.trim() !== p.label && p.onRename(e.target.value.trim())}
        />
      </label>
      <div className="menu-field">
        <span className="label">Compare on the overhead</span>
        {p.others.length === 0 && <span className="muted">Make a second variant first.</span>}
        {p.others.length > 0 && (
          <div className="btn-row">
            <button type="button" className="btn" aria-pressed={p.compareWith === null || !p.others.some((e) => e.file === p.compareWith)} onClick={() => p.onCompare(null)}>
              Off
            </button>
            {p.others.map((e) => (
              <button key={e.file} type="button" className="btn mono" aria-pressed={p.compareWith === e.file} title={e.file} onClick={() => p.onCompare(e.file)}>
                {variantLabel(e.scene)}
              </button>
            ))}
          </div>
        )}
      </div>
      <button type="button" role="menuitem" className="menu-item danger" disabled={p.others.length === 0} title={p.others.length === 0 ? 'The only variant: archive the scene in the Project panel' : undefined} onClick={p.onArchive}>
        Archive this variant…
      </button>
    </div>
  );
}

/**
 * Project panel: snapshots taken on save (and named ones), newest first. Preview draws one as outlines on the plan;
 * Restore brings it back as an undo step. Loose files (desktop) keep theirs in _history/ next to the file.
 */
export function VersionHistory() {
  const { listHistory, nameVersion, restoreVersion, preview, previewVersion } = useProjectStore();
  useEffect(() => () => void previewVersion(null), [previewVersion]); // a preview ends with its scene
  const [list, setList] = useState<Snapshot[] | null>(null);
  const [name, setName] = useState('');
  const reload = () => void listHistory().then(setList, (e: unknown) => useSceneStore.getState().setError(failText('Could not read the history folder', e)));
  return (
    <details onToggle={(e) => (e.currentTarget.open ? reload() : setList(null))}>
      <summary className="label">History · versions</summary>
      <form
        className="btn-row"
        onSubmit={(e) => {
          e.preventDefault();
          void nameVersion(name).then(reload);
          setName('');
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this version" aria-label="Version name" />
        <button type="submit" className="btn" disabled={!name.trim()}>
          Keep
        </button>
      </form>
      {list?.length === 0 && <p className="muted">No versions yet. Saving (and autosave) keeps one every 5 minutes in _history/ (next to a loose file).</p>}
      <ul className="history">
        {list?.map((v) => (
          <li key={v.file} className="btn-row">
            <span>
              <span className="mono">{v.time}</span>
              {v.name && <span className="history-name"> {v.name}</span>}
            </span>
            <button
              type="button"
              className="btn"
              aria-pressed={preview?.file === v.file}
              title="Draw this version as outlines on the overhead (actors and cameras that differ); click again to hide"
              onClick={() => void previewVersion(preview?.file === v.file ? null : v.file)}
            >
              Preview
            </button>
            <button type="button" className="btn" title="Bring this version into the editor (Ctrl+Z undoes, Save keeps it)" onClick={() => void restoreVersion(v.file)}>
              Restore
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
