import { useEffect, useRef, useState } from 'react';
import type { Camera, Scene } from '../model/types';
import { CUE_COLUMNS, EXPORT_PRESETS, FOCUS_COLUMNS, GAME_COLUMNS, camerasInBeat, changeColumn, departmentSections, focusList, gameSheet, lightCueList, presetColumns, projectPropColumns, projectPropList, propColumns, propList, shotColumns, withProjectFields, shotList, toCSV, toJSON } from '../model/shotlist';
import { toXLSX } from '../model/xlsx';
import { variantLabel, variantsOf } from '../model/variants';
import { useSceneStore } from '../store/sceneStore';
import { failText } from '../store/errors';
import { useProjectStore } from '../store/projectStore';
import { download } from '../ui/download';
import { Icon } from '../ui/Icon';
import { isBool, isString, isStringList, loadPref, savePref } from '../ui/storedState';
import type { PrintJob } from './ShotList';
import { planSnapshot } from '../plan/snapshot';
import { GIF_SIZES, planGif, planStill } from '../plan/planImage';
import { canSavePdf } from '../store/tauriFs';

type Scope = 'scene' | 'selection' | 'beat' | 'project';
type Format = 'csv' | 'xlsx' | 'json' | 'pdf';
type List = 'shots' | 'props' | 'focus' | 'cues' | 'game';

const LISTS: Array<[List, string, string]> = [
  ['shots', 'Shot list', 'shotlist'],
  ['props', 'Props', 'props'],
  ['focus', 'Focus marks', 'focus'],
  ['cues', 'Light cues', 'cues'],
  ['game', 'Game sheet', 'game'],
];

/** A button that writes a file: the export arrow and a verb, so it does not read as an option to tick. */
function SaveButton({ label, ...rest }: { label: string; title?: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="btn primary save" {...rest}>
      <Icon name="export" size={18} />
      {label}
    </button>
  );
}

/** Export. Lists tab: shot list, props, focus marks, cues, game sheet (scope, preset, columns, format). Plan picture tab: a still or a GIF. */
export function ExportDialog({ onClose, onPrint }: { onClose: () => void; onPrint: (job: PrintJob) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { history, fileName, selectedId, activeBeatId, setError, showGame } = useSceneStore();
  const scene = history.present;
  const { project, scenes, currentFile, compareWith } = useProjectStore();
  // Project scope: every scene in the folder, the open one with its unsaved edits.
  const projectScenes: Scene[] = scenes.map((e) => (e.file === currentFile ? scene : withProjectFields(e.scene, project?.customFields ?? [])));
  const beats = [...scene.beats].sort((a, b) => a.index - b.index);
  const [tab, setTab] = useState<'lists' | 'picture'>('lists');
  const [list, setList] = useState<List>('shots');
  const [scope, setScope] = useState<Scope>('scene');
  const [beatId, setBeatId] = useState(activeBeatId ?? beats[0]?.id ?? '');
  // The shot-list choice is remembered between sessions (the dialog opens on the shots list); the others start fresh.
  const [preset, setPreset] = useState(() => loadPref('export.preset', isString) ?? 'operator');
  const [picked, setPicked] = useState<string[]>(() => loadPref('export.columns', isStringList) ?? presetColumns(scene, 'operator'));
  const [planPage, setPlanPage] = useState(() => loadPref('export.planPage', isBool) ?? true);
  useEffect(() => savePref('export.planPage', planPage), [planPage]);
  const [depts, setDepts] = useState(() => loadPref('export.departments', isStringList) ?? ['operator', 'firstAD', 'gaffer', 'focusPuller']);
  useEffect(() => savePref('export.departments', depts), [depts]);
  const [vsOther, setVsOther] = useState(true);
  const [gifDone, setGifDone] = useState<string | null>(null); // "12 / 60" while a GIF is being made
  const [gifFrom, setGifFrom] = useState(beats[0]?.id ?? '');
  const [gifTo, setGifTo] = useState(beats[beats.length - 1]?.id ?? '');
  const [gifSpeed, setGifSpeed] = useState(1);
  const [gifWidth, setGifWidth] = useState(800);
  useEffect(() => {
    if (list !== 'shots') return;
    savePref('export.preset', preset);
    savePref('export.columns', picked);
  }, [list, preset, picked]);

  // Native modal: focus trap, Esc to close and the backdrop come with <dialog>.
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  // Selection: the selected camera, or every camera of the selected group.
  const selected: Camera[] = scene.cameras.filter((c) => c.id === selectedId || (selectedId !== null && c.groupId === selectedId));
  const cams = scope === 'scene' ? scene.cameras : scope === 'beat' ? camerasInBeat(scene, beatId) : selected;
  const propCols = (sc: Scope) => (sc === 'project' ? projectPropColumns(scene) : propColumns(scene));
  const cueCols = (sc: Scope) => (sc === 'project' ? [{ id: 'scene', label: 'Scene' }, ...CUE_COLUMNS] : CUE_COLUMNS);
  const all = list === 'shots' ? shotColumns(scene) : list === 'props' ? propCols(scope) : list === 'game' ? GAME_COLUMNS : list === 'cues' ? cueCols(scope) : FOCUS_COLUMNS;
  const columns = all.filter((c) => picked.includes(c.id));
  const perScene = (fn: (s: Scene) => ReturnType<typeof shotList>) =>
    scope === 'project' ? projectScenes.flatMap((s) => fn(s).map((r) => ({ ...r, id: `${s.id}|${r.id}` }))) : fn(scene);
  const rows =
    list === 'shots'
      ? perScene((s) => shotList(s, scope === 'project' ? s.cameras : cams, project))
      : list === 'props'
        ? scope === 'project'
          ? projectPropList(projectScenes)
          : propList(scene)
        : list === 'game'
          ? gameSheet(scene)
          : list === 'cues'
            ? perScene(lightCueList)
          : perScene((s) => focusList(s, scope === 'project' ? s.cameras : cams));
  // Compared with another variant (Variant menu): a "vs B" column, the setups only in B at the end.
  const other = list === 'shots' && scope !== 'project' && currentFile ? variantsOf(scenes, scene).find((e) => e.file === compareWith && e.file !== currentFile) : undefined;
  const otherScene = other && withProjectFields(other.scene, project?.customFields ?? []);
  const otherCams = !otherScene ? [] : scope === 'beat' ? camerasInBeat(otherScene, beatId) : scope === 'selection' ? otherScene.cameras.filter((c) => cams.some((x) => x.id === c.id)) : otherScene.cameras;
  const out = otherScene && vsOther ? changeColumn(rows, shotList(otherScene, otherCams, project), columns, variantLabel(otherScene)) : { columns, rows };
  const [, listLabel, suffix] = LISTS.find(([v]) => v === list)!;
  const base = `${fileName.replace(/\.blk$/i, '')}_${suffix}`;
  const scopeText = scope === 'project' ? `project ${project?.name ?? ''}` : scope === 'scene' ? 'whole scene' : scope === 'beat' ? `beat B${beats.find((b) => b.id === beatId)?.index ?? '?'}` : 'selection';

  const pickScope = (sc: Scope) => {
    setScope(sc);
    if (list === 'props') setPicked(propCols(sc).map((c) => c.id)); // project columns differ (scene, states)
    if (list === 'cues') setPicked(cueCols(sc).map((c) => c.id));
  };

  const run = async (fmt: Format) => {
    try {
      if (fmt === 'csv') await download(`${base}.csv`, toCSV(out.rows, out.columns), 'text/csv;charset=utf-8');
      if (fmt === 'json') await download(`${base}.json`, toJSON(scene, out.rows, out.columns), 'application/json');
      if (fmt === 'xlsx') {
        const data = toXLSX(
          scene.name,
          out.columns.map((c) => c.label),
          out.rows.map((r) => out.columns.map((c) => r.cells[c.id] ?? '')),
        );
        await download(`${base}.xlsx`, data, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      }
      if (fmt === 'pdf') {
        const detail = list === 'shots' ? ` · ${scopeText} · ${EXPORT_PRESETS[preset]?.label ?? 'custom columns'}` : list === 'focus' || list === 'props' || list === 'cues' ? ` · ${scopeText}` : '';
        print(`${listLabel}${detail}${out.rows === rows ? '' : ` · vs ${variantLabel(otherScene!)}`}`, [{ columns: out.columns }], out.rows);
      }
    } catch (err) {
      setError(failText(`Export ${fmt.toUpperCase()} failed`, err, 'Try again or pick another format.'));
    }
  };
  /** The plan alone: a still of the current beat, or the whole scene playing as a GIF. */
  const image = async (fmt: 'png' | 'jpg' | 'gif') => {
    const name = `${fileName.replace(/\.blk$/i, '')}_overhead.${fmt}`;
    try {
      if (fmt === 'gif') {
        const data = await planGif({ fromId: gifFrom, toId: gifTo, speed: gifSpeed, width: gifWidth }, (done, total) => setGifDone(`${done} / ${total}`));
        await download(name, data, 'image/gif');
      } else await download(name, await planStill(fmt === 'png' ? 'image/png' : 'image/jpeg'), `image/${fmt === 'png' ? 'png' : 'jpeg'}`);
    } catch (err) {
      setError(failText(`Export ${fmt.toUpperCase()} failed`, err, 'Close the dialog, check the overhead is showing, then try again.'));
    } finally {
      setGifDone(null);
    }
  };
  const print = (subtitle: string, sections: PrintJob['sections'], printed = rows) => {
    onClose();
    onPrint({ title: scene.name, subtitle, sections, rows: printed, plan: planPage && scope !== 'project' ? (planSnapshot() ?? undefined) : undefined });
  };

  return (
    <dialog ref={ref} className="export-dialog" onClose={onClose} aria-label="Export">
      <div className="label">Export</div>
      <div className="btn-row" role="group" aria-label="What to export">
        <button type="button" className="beat" aria-pressed={tab === 'lists'} onClick={() => setTab('lists')}>
          Lists
        </button>
        <button type="button" className="beat" aria-pressed={tab === 'picture'} onClick={() => setTab('picture')}>
          Overhead image
        </button>
      </div>

      {tab === 'lists' && (
        <>
          <fieldset className="field">
            <legend className="label">List</legend>
            <div className="btn-row">
              {LISTS.filter(([v]) => v !== 'game' || showGame).map(([v, l]) => (
                <label key={v} className="check">
                  <input
                    type="radio"
                    name="list"
                    disabled={(v === 'game' && !scene.game) || (v === 'cues' && !scene.lights.length)}
                    checked={list === v}
                    onChange={() => {
                      // The prop list and the cue sheet have no selection / beat scope.
                      const sc = (v === 'props' || v === 'cues') && scope !== 'project' ? 'scene' : scope;
                      setList(v);
                      setScope(sc);
                      setPreset(v === 'shots' ? 'operator' : 'custom');
                      setPicked(v === 'shots' ? presetColumns(scene, 'operator') : (v === 'props' ? propCols(sc) : v === 'game' ? GAME_COLUMNS : v === 'cues' ? cueCols(sc) : FOCUS_COLUMNS).map((c) => c.id));
                    }}
                  />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>

          {list !== 'game' && (
            <fieldset className="field">
              <legend className="label">Scope</legend>
              <div className="btn-row">
                {(
                  [
                    ['scene', 'Scene'],
                    ['selection', 'Selection'],
                    ['beat', 'Beat'],
                  ] as const
                )
                  .filter(([v]) => (list !== 'props' && list !== 'cues') || v === 'scene')
                  .map(([v, l]) => (
                    <label key={v} className="check">
                      <input type="radio" name="scope" checked={scope === v} onChange={() => pickScope(v)} />
                      {l}
                    </label>
                  ))}
                <label className={project ? 'check' : 'check muted'} title={project ? undefined : 'Open a project folder (Project button)'}>
                  <input type="radio" name="scope" disabled={!project} checked={scope === 'project'} onChange={() => pickScope('project')} />
                  Project
                </label>
              </div>
              {scope === 'beat' && (
                <select value={beatId} onChange={(e) => setBeatId(e.target.value)} aria-label="Beat">
                  {beats.map((b) => (
                    <option key={b.id} value={b.id}>
                      B{b.index} · {b.label}
                    </option>
                  ))}
                </select>
              )}
              {scope === 'selection' && selected.length === 0 && <span className="muted">Select a camera or coverage group on the overhead.</span>}
            </fieldset>
          )}

          <fieldset className="field">
            <legend className="label">Columns</legend>
            {list === 'shots' && (
              <label className="field">
                <span className="muted">Preset (a department's usual columns)</span>
                <select
                  aria-label="Preset"
                  value={preset}
                  onChange={(e) => {
                    setPreset(e.target.value);
                    setPicked(presetColumns(scene, e.target.value));
                  }}
                >
                  {Object.entries(EXPORT_PRESETS).map(([k, p]) => (
                    <option key={k} value={k}>
                      {p.label}
                    </option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
              </label>
            )}
            {/* A preset already says which columns: the long tick list opens only when asked for, or once it is a custom pick. */}
            <details key={list} open={list !== 'shots' || preset === 'custom' || undefined}>
              <summary>
                Pick columns one by one (<span className="mono">{columns.length}</span> of <span className="mono">{all.length}</span> ticked)
              </summary>
              <div className="column-grid">
                {all.map((c) => (
                  <label key={c.id} className="check">
                    <input
                      type="checkbox"
                      checked={picked.includes(c.id)}
                      onChange={() => {
                        setPreset('custom');
                        setPicked(picked.includes(c.id) ? picked.filter((x) => x !== c.id) : [...picked, c.id]);
                      }}
                    />
                    {c.label}
                  </label>
                ))}
              </div>
            </details>
            {otherScene && (
              <label className="check" title="Adds a column with what changed against the compared variant; its setups not in this one come last as Gone">
                <input type="checkbox" checked={vsOther} onChange={() => setVsOther(!vsOther)} />
                Compare with {variantLabel(otherScene)} (vs column)
              </label>
            )}
          </fieldset>

          <fieldset className="field">
            <legend className="label">PDF options</legend>
            <label className={scope === 'project' ? 'check muted' : 'check'} title={scope === 'project' ? 'A project PDF covers many scenes: no overhead page' : 'Page 1 of the PDF: the overhead as it is now (level, beat, layers), the list from page 2'}>
              <input type="checkbox" disabled={scope === 'project'} checked={planPage && scope !== 'project'} onChange={() => setPlanPage(!planPage)} />
              Overhead page in PDF
            </label>
            {list === 'shots' && (
              <>
                <span className="muted">Or one PDF with a section for each ticked department (its preset columns):</span>
                <div className="btn-row">
                  {Object.entries(EXPORT_PRESETS)
                    .filter(([k]) => k !== 'all')
                    .map(([k, p]) => (
                      <label key={k} className="check">
                        <input type="checkbox" checked={depts.includes(k)} onChange={() => setDepts(depts.includes(k) ? depts.filter((d) => d !== k) : [...depts, k])} />
                        {p.label}
                      </label>
                    ))}
                </div>
                <div className="btn-row">
                  <SaveButton
                    label="Save PDF per department"
                    title="One PDF: the overhead page, then each ticked department's preset columns from a new page"
                    disabled={rows.length === 0 || depts.length === 0}
                    onClick={() => print(`${listLabel} · ${scopeText} · per department`, departmentSections(scene, depts))}
                  />
                </div>
              </>
            )}
          </fieldset>

          <div className="dialog-actions">
            <div className="muted">
              {rows.length === 0 ? (
                'Nothing to save: this list has no rows in this scope.'
              ) : columns.length === 0 ? (
                'Tick at least one column.'
              ) : (
                <>
                  <span className="mono">{out.rows.length}</span> rows · <span className="mono">{out.columns.length}</span> columns. Click a format to save the file:
                </>
              )}
            </div>
            <div className="btn-row">
              {(['csv', 'xlsx', 'json', 'pdf'] as const).map((f) => (
                <SaveButton key={f} label={`Save ${f.toUpperCase()}`} disabled={rows.length === 0 || columns.length === 0} onClick={() => void run(f)} />
              ))}
              <button type="button" className="btn" onClick={() => ref.current?.close()}>
                Close
              </button>
            </div>
            {!canSavePdf() && <div className="muted">Save PDF opens the print dialog — choose “Save as PDF”.</div>}
          </div>
        </>
      )}

      {tab === 'picture' && (
        <>
          <fieldset className="field">
            <legend className="label">Still picture</legend>
            <span className="muted">The overhead as it is now (the active beat), 2000 px wide.</span>
            <div className="btn-row">
              {(['png', 'jpg'] as const).map((f) => (
                <SaveButton key={f} label={`Save ${f.toUpperCase()}`} disabled={!!gifDone} onClick={() => void image(f)} />
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend className="label">Animation</legend>
            <span className="muted">The overhead playing through the picked beats: actors walk, cameras move. 10 frames a second.</span>
            <div className="btn-row">
              <select value={gifFrom} onChange={(e) => setGifFrom(e.target.value)} aria-label="GIF from beat" title="GIF starts at this beat">
                {beats.map((b) => (
                  <option key={b.id} value={b.id}>
                    From B{b.index} · {b.label}
                  </option>
                ))}
              </select>
              <select value={gifTo} onChange={(e) => setGifTo(e.target.value)} aria-label="GIF to beat" title="GIF ends after this beat">
                {beats.map((b) => (
                  <option key={b.id} value={b.id}>
                    To B{b.index} · {b.label}
                  </option>
                ))}
              </select>
              <select value={gifSpeed} onChange={(e) => setGifSpeed(Number(e.target.value))} aria-label="GIF speed">
                {[0.5, 1, 2].map((v) => (
                  <option key={v} value={v}>
                    {v}× speed
                  </option>
                ))}
              </select>
              <select value={gifWidth} onChange={(e) => setGifWidth(Number(e.target.value))} aria-label="GIF width">
                {GIF_SIZES.map((v) => (
                  <option key={v} value={v}>
                    {v} px
                  </option>
                ))}
              </select>
            </div>
            <div className="btn-row">
              <SaveButton label={gifDone ? `Making GIF ${gifDone}` : 'Save GIF'} disabled={!!gifDone} onClick={() => void image('gif')} />
            </div>
          </fieldset>
          <div className="dialog-actions">
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => ref.current?.close()}>
                Close
              </button>
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}
