import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BranchGraph } from './BranchGraph';
import {
  DEFAULT_TABLE_COLUMNS,
  CUE_COLUMNS,
  FOCUS_COLUMNS,
  addCustomColumn,
  camerasInBeat,
  focusList,
  lightCueList,
  formatCell,
  propColumns,
  propList,
  rowDiff,
  removeCustomColumn,
  setCameraCustom,
  setCustomColumnType,
  shareColumn,
  shotColumns,
  unshareColumn,
  shotList,
  withProjectFields,
  viewRows,
  type ShotColumn,
  type ShotRow,
} from '../model/shotlist';
import { moveCamera } from '../model/camera';
import { poseAtBeat } from '../model/playback';
import { deleteObject, duplicateAt, findTransform, newId } from '../model/scene';
import { propTransform } from '../model/props';
import { useDismiss } from '../plan/ContextMenu';
import { groupStyle } from '../plan/marks';
import { useSceneStore } from '../store/sceneStore';
import { failText } from '../store/errors';
import { useProjectStore } from '../store/projectStore';
import { variantLabel, variantsOf } from '../model/variants';
import { blurOnEnter } from './fields';
import { ExportDialog } from './ExportDialog';
import { applySetupOrder, bestSetupOrder, orderCost } from '../model/setupOrder';
import { setupsOf } from '../model/setups';
import { isStringList, useStoredState } from '../ui/storedState';
import { canSavePdf, savePdfWithDialog } from '../store/tauriFs';

type CustomType = NonNullable<ShotColumn['field']>['type'];
type View = 'shots' | 'props' | 'focus' | 'cues' | 'graph';
const VIEWS: Array<[View, string]> = [
  ['shots', 'Shots'],
  ['props', 'Props'],
  ['focus', 'Focus'],
  ['cues', 'Cues'],
  ['graph', 'Graph'], // game layer only
];
const isView = (v: unknown): v is View => VIEWS.some(([k]) => k === v);
const CUSTOM_TYPES: Array<[CustomType, string]> = [
  ['text', 'Text'],
  ['number', 'Number'],
  ['boolean', 'Yes / no'],
  ['enum', 'List'],
];

export interface PrintJob {
  title: string;
  subtitle: string;
  /** One table each over the same rows; "PDF per department" gives each department its own, from a new page. */
  sections: Array<{ heading?: string; columns: ShotColumn[] }>;
  rows: ShotRow[];
  /** The plan drawing (SVG markup from planSnapshot) for page 1; the table starts on page 2. */
  plan?: string;
}

/** Table on paper for "PDF": rendered only for the print media query, then the browser's print dialog saves it. */
function PrintSheet({ job }: { job: PrintJob }) {
  return (
    <div className="print-sheet">
      <h1>{job.title}</h1>
      <p>{job.subtitle}</p>
      {job.plan && <div className="print-plan" dangerouslySetInnerHTML={{ __html: job.plan }} />}
      {job.sections.map((s, i) => (
        <section key={i} className="print-section">
          {s.heading && <h2>{s.heading}</h2>}
          <table>
            <thead>
              <tr>
                {s.columns.map((c) => (
                  <th key={c.id}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {job.rows.map((r) => (
                <tr key={r.id}>
                  {s.columns.map((c) => (
                    <td key={c.id}>{formatCell(r.cells[c.id] ?? '', c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

/** Right-click menu of a shot list row: bring it into view, duplicate it (a camera lands as the next setup), delete it. */
function RowMenu({ id, x, y, onClose, onShow }: { id: string; x: number; y: number; onClose: () => void; onShow: (id: string) => void }) {
  const { history, apply, select } = useSceneStore();
  useDismiss(onClose);
  const scene = history.present;
  const prop = scene.props.find((p) => p.id === id);
  const t = prop ? propTransform(scene, prop) : findTransform(scene, id);
  const run = (f: () => void) => () => {
    f();
    onClose();
  };
  const duplicate = () => {
    if (!t) return;
    const copyId = newId(scene, prop ? 'p' : 'c');
    const index = scene.cameras.findIndex((c) => c.id === id);
    apply((s) => {
      const d = duplicateAt(s, id, copyId, { x: t.pos.x + 0.5, y: t.pos.y }, t.levelId);
      return index < 0 ? d : moveCamera(d, copyId, index + 1);
    });
    select(copyId);
  };
  return (
    <div className="selection-bar menu" role="menu" style={{ position: 'fixed', left: x, top: y, transform: 'none' }}>
      <button className="btn" type="button" disabled={!t} onClick={run(() => onShow(id))}>
        Show on overhead
      </button>
      <button className="btn" type="button" disabled={!t} onClick={run(duplicate)} title={prop ? 'Copy of the prop' : 'Copy of the camera as the next setup'}>
        Duplicate
      </button>
      <button
        className="btn"
        type="button"
        onClick={run(() => {
          apply((s) => deleteObject(s, id));
          select(null);
        })}
      >
        Delete
      </button>
    </div>
  );
}

/** Shot list docked under the plan. Derived from the scene on every render, so it is always current. */
/** `exporting`: the Export dialog is open (the top bar's Export button owns it, so it also works with the shot list hidden). */
export function ShotList({ exporting, onExportClose }: { exporting: boolean; onExportClose: () => void }) {
  const { history, selectedId, select, apply, activeBeatId, setError, setShowOnPlan, showGame } = useSceneStore();
  // Rows follow the picked beat (actors where they stand in it); edits still go to the data through apply.
  const scene = useMemo(() => poseAtBeat(history.present, activeBeatId), [history.present, activeBeatId]);
  const { project, updateProject, scenes, currentFile, compareWith } = useProjectStore();
  // With a project open, column definitions are shared by every scene: each change here goes to project.json too.
  const share = (id: string) => project && void updateProject((p) => shareColumn(p, useSceneStore.getState().history.present, id));
  const [visible, setVisible] = useStoredState('shotlist.columns', DEFAULT_TABLE_COLUMNS, isStringList);
  const [storedView, setView] = useStoredState<View>('shotlist.view', 'shots', isView);
  const view = storedView === 'graph' && !(showGame && scene.game) ? 'shots' : storedView;
  const [beatOnly, setBeatOnly] = useState(false);
  const [picker, setPicker] = useState(false);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<{ col: string; dir: 1 | -1 } | null>(null);
  // Drag a row to change the setup order, a header to change the column order (shots table only).
  const [drag, setDrag] = useState<{ kind: 'row' | 'col'; id: string } | null>(null);
  const closeRowMenu = useCallback(() => setRowMenu(null), []);
  // Right-click on a row: its object (camera or prop) and where the menu opens (viewport px).
  const [rowMenu, setRowMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  // Once the sheet is in the DOM: the desktop app (Windows, macOS) writes the PDF itself, elsewhere the print dialog saves it. Then drop the sheet.
  useEffect(() => {
    if (!printJob) return;
    if (!canSavePdf()) {
      window.print();
      setPrintJob(null);
      return;
    }
    const name = `${printJob.title.replace(/[<>:"/\\|?*]+/g, '').trim() || 'shot list'}.pdf`;
    savePdfWithDialog(name)
      .then((path) => path && useSceneStore.getState().setNotice(`Saved ${path}`))
      .catch((e) => setError(failText('Could not save the PDF', e)))
      .finally(() => setPrintJob(null));
  }, [printJob, setError]);

  const all = shotColumns(scene);
  // Names come from the project's template, so the column only makes sense with a project open.
  const cams = beatOnly ? camerasInBeat(scene, activeBeatId) : scene.cameras;
  // Props and focus marks show every column; the picker and custom columns belong to the shot list.
  const shown = visible.flatMap((id) => all.filter((c) => c.id === id && (project || c.id !== 'name'))); // in the order the user arranged
  const cols = view === 'props' ? propColumns(scene) : view === 'focus' ? FOCUS_COLUMNS : view === 'cues' ? CUE_COLUMNS : shown;
  const dropCol = (on: string) => {
    if (drag?.kind !== 'col' || drag.id === on) return;
    const rest = visible.filter((v) => v !== drag.id);
    rest.splice(rest.indexOf(on), 0, drag.id);
    setVisible(rest);
  };
  const allRows = view === 'props' ? propList(scene) : view === 'focus' ? focusList(scene, cams) : view === 'cues' ? lightCueList(scene) : shotList(scene, cams, project);
  const noun = view === 'props' ? 'props' : view === 'focus' ? 'marks' : view === 'cues' ? 'cues' : 'setups';
  const rows = viewRows(allRows, cols, filter, sort);
  // Cameras of the setup marked Shoot first (a mark beside its setup label, not in exports).
  const firstIds = new Set(setupsOf(scene).find((g) => g.some((c) => c.id === scene.firstSetup))?.map((c) => c.id) ?? []);
  // Compare with another variant (the plan's Compare): mark new setups, changed cells, and list the ones it no longer has.
  const other = view === 'shots' && currentFile ? variantsOf(scenes, history.present).find((e) => e.file === compareWith && e.file !== currentFile) : undefined;
  const otherScene = useMemo(() => other && poseAtBeat(withProjectFields(other.scene, project?.customFields ?? []), activeBeatId), [other, project, activeBeatId]);
  const diff = otherScene ? rowDiff(shotList(otherScene, beatOnly ? camerasInBeat(otherScene, activeBeatId) : otherScene.cameras, project), allRows, cols) : null;
  const otherLabel = other ? variantLabel(other.scene) : '';
  // Header click: ascending → descending → setup order.
  const nextSort = (col: string) => setSort(sort?.col !== col ? { col, dir: 1 } : sort.dir === 1 ? { col, dir: -1 } : null);
  const beat = scene.beats.find((b) => b.id === activeBeatId);

  const addColumn = (label: string) => {
    const used = new Set([...(scene.customFields ?? []), ...(project?.customFields ?? [])].map((f) => f.id));
    let i = 1;
    while (used.has(`f${i}`)) i++;
    const id = `f${i}`;
    apply((s) => addCustomColumn(s, id, label));
    share(id);
    setVisible([...visible, `c:${id}`]);
  };
  // Setup order with the fewest changes (lights / facing where the cameras stand in the picked beat).
  const bestOrder = () => {
    const now = orderCost(scene, scene.cameras.map((c) => c.id));
    const ids = bestSetupOrder(scene);
    const next = orderCost(scene, ids);
    const { setNotice } = useSceneStore.getState();
    if (next.changes === now.changes && next.minutes === now.minutes) return setNotice(`Setup order is already the best: ${now.changes} changes, ${now.minutes} min`);
    apply((s) => applySetupOrder(s, ids));
    setSort(null);
    setNotice(`Setup order: ${now.changes} → ${next.changes} changes, ${now.minutes} → ${next.minutes} min`);
  };

  return (
    <section className="shotlist" aria-label="Shot list">
      <div className="shotlist-bar">
        <div className="btn-row" role="group" aria-label="Table">
          {VIEWS.filter(([v]) => v !== 'graph' || (showGame && scene.game)).map(([v, l]) => (
            <button
              key={v}
              type="button"
              className="beat"
              aria-pressed={view === v}
              onClick={() => {
                setView(v);
                setSort(null);
              }}
            >
              {l}
            </button>
          ))}
        </div>
        {view !== 'graph' && (
          <span className="label">
            <span className="mono">{rows.length === allRows.length ? rows.length : `${rows.length}/${allRows.length}`}</span> {noun}
          </span>
        )}
        {diff && (
          <span className="label diff-sum" title={`Compared with variant ${otherLabel} (${other!.file}); turn it off in the Variant menu`}>
            vs {otherLabel}: <span className="mono">{diff.added.size}</span> new · <span className="mono">{diff.changed.size}</span> changed · <span className="mono">{diff.removed.length}</span> gone
          </span>
        )}
        {view !== 'props' && view !== 'cues' && view !== 'graph' && (
          <label className="check">
            <input type="checkbox" checked={beatOnly} onChange={(e) => setBeatOnly(e.target.checked)} />
            Only {beat ? `B${beat.index}` : 'current beat'}
          </label>
        )}
        {view !== 'graph' && (
          <input className="new-column" type="search" placeholder="Filter" aria-label="Filter table" value={filter} onChange={(e) => setFilter(e.target.value)} />
        )}
        {view === 'shots' && (
          <button type="button" className="btn" aria-expanded={picker} onClick={() => setPicker(!picker)}>
            Columns
          </button>
        )}
        {view === 'shots' && (
          <input
            className="new-column"
            placeholder="+ Column (Enter)"
            aria-label="New column"
            onKeyDown={(e) => {
              const v = e.currentTarget.value.trim();
              if (e.key === 'Enter' && v) {
                addColumn(v);
                e.currentTarget.value = '';
              }
            }}
          />
        )}
        {view === 'shots' && (
          <button
            type="button"
            className="btn"
            disabled={setupsOf(scene).length < 2}
            onClick={bestOrder}
            title="The setup marked Shoot first (right-click a camera → Setup), else the master (widest frame) first, then the fewest changes: turnarounds (15 min), relights (15 min), rig changes (rig setup + 10 min). Cameras rolling together move as one setup. One undo step"
          >
            Best order
          </button>
        )}
      </div>

      {picker && view === 'shots' && (
        <div className="column-picker" role="group" aria-label="Shot list columns">
          {all.map((c) => (
            <span key={c.id} className="check">
              <input
                type="checkbox"
                id={`col-${c.id}`}
                checked={visible.includes(c.id)}
                onChange={() => setVisible(visible.includes(c.id) ? visible.filter((v) => v !== c.id) : [...visible, c.id])}
              />
              <label htmlFor={`col-${c.id}`}>{c.label}</label>
              {c.field && (
                <select
                  value={c.field.type}
                  aria-label={`Type of column ${c.label}`}
                  onChange={(e) => {
                    apply((s) => setCustomColumnType(s, c.field!.id, e.target.value as CustomType));
                    if (project?.customFields.some((f) => f.id === c.field!.id)) share(c.field!.id);
                  }}
                >
                  {CUSTOM_TYPES.map(([t, l]) => (
                    <option key={t} value={t}>
                      {l}
                    </option>
                  ))}
                </select>
              )}
              {c.field?.type === 'enum' && (
                <input
                  key={(c.field.options ?? []).join(',')}
                  defaultValue={(c.field.options ?? []).join(', ')}
                  placeholder="Options, comma-separated"
                  aria-label={`Options of column ${c.label}`}
                  onKeyDown={blurOnEnter}
                  onBlur={(e) => {
                    const options = e.target.value.split(',').map((o) => o.trim()).filter(Boolean);
                    if (options.join(',') === (c.field!.options ?? []).join(',')) return;
                    apply((s) => setCustomColumnType(s, c.field!.id, 'enum', options));
                    if (project?.customFields.some((f) => f.id === c.field!.id)) share(c.field!.id);
                  }}
                />
              )}
              {c.field && project && !project.customFields.some((f) => f.id === c.field!.id) && (
                <button type="button" className="btn" title="Share this column with every scene of the project" onClick={() => share(c.field!.id)}>
                  → Project
                </button>
              )}
              {c.custom && (
                <button
                  type="button"
                  className="btn"
                  aria-label={`Delete column ${c.label}`}
                  onClick={() => {
                    apply((s) => removeCustomColumn(s, c.id.slice(2)));
                    if (project) void updateProject((p) => unshareColumn(p, c.id.slice(2)));
                  }}
                >
                  ✕
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {view === 'graph' ? (
        <div className="shotlist-scroll">
          <BranchGraph />
        </div>
      ) : (
        <div className="shotlist-scroll">
          <table className="shot-table">
            <thead>
              <tr>
                {cols.map((c) => (
                  <th
                    key={c.id}
                    className="label"
                    aria-sort={sort?.col === c.id ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                    draggable={view === 'shots'}
                    onDragStart={() => setDrag({ kind: 'col', id: c.id })}
                    onDragOver={(e) => drag?.kind === 'col' && e.preventDefault()}
                    onDrop={() => dropCol(c.id)}
                    onDragEnd={() => setDrag(null)}
                  >
                    <button type="button" className="th-sort" onClick={() => nextSort(c.id)} title="Sort (click again to reverse, third click = setup order)">
                      {c.label}
                      {sort?.col === c.id ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                // Focus rows are "camera|mark": the row picks its camera.
                <tr
                  key={r.id}
                  className={diff?.added.has(r.id) ? 'diff-new' : undefined}
                  aria-selected={r.id.split('|')[0] === selectedId}
                  onClick={() => select(r.id.split('|')[0]!)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    select(r.id.split('|')[0]!);
                    setRowMenu({ id: r.id.split('|')[0]!, x: e.clientX, y: e.clientY });
                  }}
                  draggable={view === 'shots' && !sort}
                  title={[diff?.added.has(r.id) ? `New: not in ${otherLabel}` : '', view === 'shots' && !sort ? 'Drag to change the setup order' : ''].filter(Boolean).join(' · ') || undefined}
                  onDragStart={() => setDrag({ kind: 'row', id: r.id })}
                  onDragOver={(e) => drag?.kind === 'row' && e.preventDefault()}
                  onDrop={() => drag?.kind === 'row' && drag.id !== r.id && apply((s) => moveCamera(s, drag.id, s.cameras.findIndex((c) => c.id === r.id)))}
                  onDragEnd={() => setDrag(null)}
                >
                  {cols.map((c) => {
                    const v = r.cells[c.id] ?? '';
                    if (c.custom) {
                      const fid = c.id.slice(2);
                      const set = (raw: string | boolean) => apply((s) => setCameraCustom(s, r.id, fid, raw));
                      const label = `${c.label} ${r.cells.setup}`;
                      if (c.field?.type === 'boolean')
                        return (
                          <td key={c.id}>
                            <input type="checkbox" checked={v === 'yes'} aria-label={label} onClick={(e) => e.stopPropagation()} onChange={(e) => set(e.target.checked)} />
                          </td>
                        );
                      if (c.field?.type === 'enum')
                        return (
                          <td key={c.id}>
                            <select className="cell-input" value={String(v)} aria-label={label} onClick={(e) => e.stopPropagation()} onChange={(e) => set(e.target.value)}>
                              <option value="">—</option>
                              {(c.field.options ?? []).map((o) => (
                                <option key={o} value={o}>
                                  {o}
                                </option>
                              ))}
                            </select>
                          </td>
                        );
                      return (
                        <td key={c.id}>
                          <input
                            key={`${r.id}:${String(v)}`}
                            className={c.field?.type === 'number' ? 'cell-input mono' : 'cell-input'}
                            inputMode={c.field?.type === 'number' ? 'decimal' : undefined}
                            defaultValue={String(v)}
                            aria-label={`${c.label} ${r.cells.setup}`}
                            onKeyDown={blurOnEnter}
                            onBlur={(e) => {
                              const t = e.target.value.trim();
                              if (t === String(v)) return;
                              if (c.field?.type === 'number' && t !== '' && !Number.isFinite(Number(t.replace(',', '.')))) {
                                setError(`${c.label} takes numbers: "${t}" was not saved.`);
                                e.target.value = String(v);
                                return;
                              }
                              set(t);
                            }}
                          />
                        </td>
                      );
                    }
                    const was = diff?.changed.get(r.id)?.get(c.id);
                    const cls = [typeof v === 'number' || c.id === 'setup' ? 'mono' : '', v === 'WRONG SIDE' ? 'warn' : '', was !== undefined ? 'diff' : ''].join(' ').trim();
                    return (
                      <td key={c.id} className={cls || undefined} title={was !== undefined ? `${otherLabel}: ${was || '—'}` : undefined}>
                        {c.id === 'group' && v !== '' && <span className="swatch" style={groupStyle(history.present.groups.find((g) => g.id === history.present.cameras.find((x) => x.id === r.id)?.groupId)?.color)} />}
                        {formatCell(v, c)}
                        {c.id === 'setup' && firstIds.has(r.id) && <span className="muted"> · first</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {diff?.removed.map((r) => (
                <tr key={`gone:${r.id}`} className="diff-gone" title={`Only in ${otherLabel}`}>
                  {cols.map((c) => (
                    <td key={c.id} className={typeof r.cells[c.id] === 'number' || c.id === 'setup' ? 'mono' : undefined}>
                      {formatCell(r.cells[c.id] ?? '', c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {allRows.length === 0 && view === 'shots' && <p className="muted">No cameras{beatOnly ? ' in this beat' : ''}. Place a camera (C) or coverage (G).</p>}
          {allRows.length === 0 && view === 'props' && <p className="muted">No props. Place one with P.</p>}
          {allRows.length === 0 && view === 'focus' && <p className="muted">No focus marks. Add them in the camera inspector.</p>}
          {allRows.length > 0 && rows.length === 0 && <p className="muted">Nothing matches “{filter}”.</p>}
        </div>
      )}
      {rowMenu && <RowMenu {...rowMenu} onClose={closeRowMenu} onShow={setShowOnPlan} />}

      {/* In the body, not in this section: the section is not drawn while the shot list is hidden. */}
      {exporting && createPortal(<ExportDialog onClose={onExportClose} onPrint={setPrintJob} />, document.body)}
      {printJob && createPortal(<PrintSheet job={printJob} />, document.body)}
    </section>
  );
}
