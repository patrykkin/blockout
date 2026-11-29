import { useEffect, useState } from 'react';
import type { HierarchyLevel, Project, ProjectType, Scene, SensorDef } from '../model/types';
import {
  PROJECT_TYPES,
  addLevel,
  addOwnLensSet,
  addOwnRig,
  addOwnSensor,
  addSensorMode,
  removeSensorMode,
  renameOwnSensor,
  updateSensorMode,
  removeOwn,
  SHOT_KEYS,
  UNTITLED_PROJECT,
  moveLevel,
  parsePathValue,
  setScenePath,
  projectTree,
  removeLevel,
  setProjectType,
  setQuickLens,
  setVocab,
  quickLensesFrom,
  toggleShipped,
  type VocabKey,
  shotName,
  unknownTemplateKeys,
  updateLevel,
  type TreeNode,
} from '../model/project';
import { presetScene, type LocationPresetId } from '../model/locations';
import { LENS_SETS, LOCATION_PRESETS, RIGS, SENSORS } from '../model/defaults';
import { isDirty, useProjectStore } from '../store/projectStore';
import { unfiledScenes } from '../model/library';
import { useSceneStore } from '../store/sceneStore';
import { canOpenFolders, type DirHandle } from '../store/projectFs';
import { isTauri } from '@tauri-apps/api/core';
import { recentTauriFolders } from '../store/tauriFs';
import { recentHandles } from '../store/handleStore';
import { blurOnEnter } from './fields';
import { VersionHistory } from './Variants';
import { Backdrops } from './Backdrops';
import { variantGroup, variantLabel } from '../model/variants';

/** The project's own sensors / rigs / lens sets: a list with Remove, and a one-line form to add one (label + two values). */
function OwnList({ title, items, fields, onAdd, onRemove }: {
  title: string;
  items: Array<{ id: string; label: string; detail: string }>;
  fields: [string, string];
  onAdd: (label: string, a: string, b: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <fieldset className="field">
      <legend className="label">{title}</legend>
      {items.map((x) => (
        <div key={x.id} className="btn-row">
          <span>
            {x.label} <span className="mono">{x.detail}</span>
          </span>
          <button type="button" className="btn" onClick={() => onRemove(x.id)}>
            Remove
          </button>
        </div>
      ))}
      <form
        className="btn-row"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          onAdd(String(f.get('label') ?? ''), String(f.get('a') ?? ''), String(f.get('b') ?? ''));
          e.currentTarget.reset();
        }}
      >
        <input name="label" aria-label={`${title}: name`} placeholder="Name" required />
        <input name="a" className="mono" aria-label={`${title}: ${fields[0]}`} placeholder={fields[0]} required />
        <input name="b" className="mono" aria-label={`${title}: ${fields[1]}`} placeholder={fields[1]} />
        <button type="submit" className="btn">
          Add
        </button>
      </form>
    </fieldset>
  );
}

const own = <T extends { id: string }>(list: T[]) => list.filter((x) => x.id.startsWith('own-'));

/** Own sensors edited in place: name, and each recording mode's name and gate (mm). Changes reach the open scene's copy. */
function OwnSensors({ sensors, update }: { sensors: SensorDef[]; update: (recipe: (p: Project) => Project) => void }) {
  return (
    <>
      {sensors.map((x) => (
        <fieldset key={x.id} className="field">
          <legend className="label">Own sensor · {x.label}</legend>
          <div className="btn-row">
            <CommitInput value={x.label} label={`${x.label}: name`} onCommit={(v) => update((p) => renameOwnSensor(p, x.id, v))} />
            <button type="button" className="btn" onClick={() => update((p) => removeOwn(p, 'sensors', x.id))}>
              Remove
            </button>
          </div>
          {x.modes.map((m) => (
            <div key={m.id} className="btn-row">
              <CommitInput value={m.label} label={`${x.label} mode name`} onCommit={(v) => update((p) => updateSensorMode(p, x.id, m.id, { label: v }))} />
              <CommitInput className="mono" value={String(m.widthMm)} label={`${m.label} width mm`} onCommit={(v) => update((p) => updateSensorMode(p, x.id, m.id, { widthMm: Number(v) }))} />
              <CommitInput className="mono" value={String(m.heightMm)} label={`${m.label} height mm`} onCommit={(v) => update((p) => updateSensorMode(p, x.id, m.id, { heightMm: Number(v) }))} />
              <button type="button" className="btn" aria-label={`Remove mode ${m.label}`} disabled={x.modes.length === 1} title={x.modes.length === 1 ? 'A sensor keeps at least one mode' : undefined} onClick={() => update((p) => removeSensorMode(p, x.id, m.id))}>
                ✕
              </button>
            </div>
          ))}
          <form
            className="btn-row"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              update((p) => addSensorMode(p, x.id, String(f.get('label') ?? ''), Number(f.get('w')), Number(f.get('h'))));
              e.currentTarget.reset();
            }}
          >
            <input name="label" aria-label={`${x.label}: new mode name`} placeholder="Mode name" />
            <input name="w" className="mono" aria-label={`${x.label}: new mode width mm`} placeholder="Width mm" required />
            <input name="h" className="mono" aria-label={`${x.label}: new mode height mm`} placeholder="Height mm" required />
            <button type="submit" className="btn">
              + Mode
            </button>
          </form>
        </fieldset>
      ))}
    </>
  );
}


/** Text input that commits on blur/Enter (one write of project.json, not one per letter). */
function CommitInput({ value, onCommit, className, label, placeholder }: { value: string; onCommit: (v: string) => void; className?: string; label: string; placeholder?: string }) {
  return (
    <input
      key={value}
      className={className}
      defaultValue={value}
      aria-label={label}
      placeholder={placeholder}
      onKeyDown={blurOnEnter}
      onBlur={(e) => e.target.value.trim() !== value && onCommit(e.target.value.trim())}
    />
  );
}

function Tree({ node, depth }: { node: TreeNode; depth: number }) {
  const { scenes, currentFile, openScene } = useProjectStore();
  const present = useSceneStore((s) => s.history.present);
  const dirty = isDirty(useProjectStore.getState(), present);
  return (
    <ul className="tree" role={depth === 0 ? 'tree' : 'group'}>
      {node.children.map((c) => (
        <li key={`${c.key}:${c.value}`} role="treeitem" aria-expanded>
          <span className="tree-node mono">{c.label}</span>
          <Tree node={c} depth={depth + 1} />
        </li>
      ))}
      {node.files.map((f) => {
        const s = scenes.find((e) => e.file === f)?.scene;
        const current = f === currentFile;
        return (
          <li key={f} role="treeitem" aria-selected={current}>
            <button type="button" className="tree-scene" aria-current={current} title={f} onClick={() => void openScene(f)}>
              {current && dirty ? '● ' : ''}
              {s?.name ?? f}
              {s && scenes.some((e) => e.file !== f && variantGroup(e.scene) === variantGroup(s)) && <span className="mono muted"> · {variantLabel(s)}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Name and path of the open scene, editable after creation (each change = one undo step; the file keeps its name). */
function CurrentScene({ levels }: { levels: HierarchyLevel[] }) {
  const { history, apply, ask, filePath } = useSceneStore();
  const { currentFile, renameScene, archiveScene, moveScene } = useProjectStore();
  const scene = history.present;
  const file = currentFile?.split('/').pop()?.replace(/\.blk$/i, '') ?? '';
  return (
    <details className="section" open>
      <summary className="label">Current scene</summary>
      {currentFile && (
        <div className="btn-row">
          <CommitInput className="mono" value={file} label="File name" onCommit={(v) => v && void renameScene(v)} />
          <button
            type="button"
            className="btn"
            title="Move the file to _archive/ in the project folder (not deleted)"
            onClick={() => ask({ message: `Move ${currentFile} to _archive/? It stays on disk and can be moved back.`, yes: 'Archive', run: () => void archiveScene() })}
          >
            Archive
          </button>
        </div>
      )}
      {currentFile && (
        <label className="field">
          <span className="label">Folder · Enter moves the file</span>
          <CommitInput className="mono" value={currentFile.split('/').slice(0, -1).join('/')} label="Folder" placeholder="project root" onCommit={(v) => void moveScene(v)} />
        </label>
      )}
      <label className="field">
        <span className="label">Scene name</span>
        <CommitInput value={scene.name} label="Scene name" onCommit={(name) => name && apply((s) => ({ ...s, name }))} />
      </label>
      {currentFile && (
        <label className="field">
          <span className="label">Variant · A/B in the top bar</span>
          <CommitInput value={variantLabel(scene)} label="Variant label" placeholder="A" onCommit={(v) => apply((s) => ({ ...s, variantLabel: v || undefined }))} />
        </label>
      )}
      <div className="path-grid">
        {levels
          .filter((l) => !SHOT_KEYS.includes(l.key))
          .map((l) => (
            <label key={l.key} className="field">
              <span className="label">{l.label}</span>
              <CommitInput className="mono" value={String(scene.path[l.key] ?? '')} label={`Scene ${l.label}`} onCommit={(v) => apply((s) => setScenePath(s, l.key, v))} />
            </label>
          ))}
      </div>
      {(currentFile || filePath) && <VersionHistory key={scene.id} />}
    </details>
  );
}

/** Name, path and location of a new scene; used in the Project panel and in the Scene ▾ menu. */
export function NewSceneForm({ levels, onCreate }: { levels: HierarchyLevel[]; onCreate?: () => void }) {
  const { presets, newScene } = useProjectStore();
  const [name, setName] = useState('');
  const [path, setPath] = useState<Record<string, string>>({});
  const [preset, setPreset] = useState<string>('kitchen-night');

  const create = () => {
    // Numeric values stay numbers so prefixes and zero padding apply (SC014).
    const values: Scene['path'] = {};
    for (const [k, v] of Object.entries(path)) {
      const x = parsePathValue(v);
      if (x !== undefined) values[k] = x;
    }
    const base = preset.startsWith('file:') ? presets.find((p) => p.file === preset.slice(5))?.scene : presetScene(preset as LocationPresetId);
    if (!base) return;
    void newScene(name.trim() || 'New scene', values, base);
    setName('');
    onCreate?.();
  };

  return (
    <>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="SC 15 — Corridor, day" aria-label="Scene name" />
      <div className="path-grid">
        {levels
          .filter((l) => !SHOT_KEYS.includes(l.key))
          .map((l) => (
            <label key={l.key} className="field">
              <span className="label">{l.label}</span>
              <input className="mono" value={path[l.key] ?? ''} onChange={(e) => setPath({ ...path, [l.key]: e.target.value })} />
            </label>
          ))}
      </div>
      <label className="field">
        <span className="label">Location</span>
        <select value={preset} onChange={(e) => setPreset(e.target.value)}>
          {LOCATION_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          {presets.map((p) => (
            <option key={p.file} value={`file:${p.file}`}>
              Project: {p.scene.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn primary" onClick={create}>
        Create scene
      </button>
    </>
  );
}

function NewScene({ levels }: { levels: HierarchyLevel[] }) {
  return (
    <details className="section">
      <summary className="label">New scene</summary>
      <NewSceneForm levels={levels} />
    </details>
  );
}

/** New project (own folder, type, first scene), open a folder, recent folders. Shown alone with no project, folded away with one. */
function ProjectStart() {
  const { openFolder, createProject, openRecent, openRecentHandle, library, libraryProjects, loadLibrary, chooseLibrary, openLibraryProject } = useProjectStore();
  const [name, setName] = useState('');
  const [type, setType] = useState<ProjectType>('film');
  const [first, setFirst] = useState<LocationPresetId | ''>('exterior');
  const recent = recentTauriFolders();
  const [handles, setHandles] = useState<DirHandle[]>([]);
  useEffect(() => void (isTauri() ? undefined : recentHandles().then(setHandles)), []);
  useEffect(() => void loadLibrary(), [loadLibrary]);
  return (
    <>
      {libraryProjects.length > 0 && (
        <fieldset className="field">
          <legend className="label">Projects in {library?.name}</legend>
          {libraryProjects.map((e) => (
            <button key={e.folder} type="button" className="tree-scene" title={e.folder} onClick={() => void openLibraryProject(e.folder)}>
              {e.name}
            </button>
          ))}
        </fieldset>
      )}
      <fieldset className="field">
        <legend className="label">New project{library ? ` in ${library.name}` : ''}</legend>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={UNTITLED_PROJECT} aria-label="Project name" />
        <label className="field">
          <span className="label">Type · sets the hierarchy and naming</span>
          <select value={type} onChange={(e) => setType(e.target.value as ProjectType)}>
            {PROJECT_TYPES.map(([t, l]) => (
              <option key={t} value={t}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">First scene</span>
          <select value={first} onChange={(e) => setFirst(e.target.value as LocationPresetId | '')}>
            <option value="">None — empty project</option>
            {LOCATION_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn primary" onClick={() => void createProject(name, type, first || null).then(() => setName(''))}>
          Create project
        </button>
        <p className="muted">A folder named after the project is made in your library (the first time, pick the library folder: it holds all your projects).</p>
      </fieldset>
      {recent.length > 0 && (
        <fieldset className="field">
          <legend className="label">Recent</legend>
          {recent.map((p) => (
            <button key={p} type="button" className="tree-scene" title={p} onClick={() => void openRecent(p)}>
              {p.split(/[\/]/).filter(Boolean).pop()}
            </button>
          ))}
        </fieldset>
      )}
      {handles.length > 0 && (
        <fieldset className="field">
          <legend className="label">Recent</legend>
          {handles.map((d, i) => (
            <button key={i} type="button" className="tree-scene" onClick={() => void openRecentHandle(d)}>
              {d.name}
            </button>
          ))}
        </fieldset>
      )}
      <div className="btn-row">
        <button type="button" className="btn" title={library?.path ?? library?.name} onClick={() => void chooseLibrary()}>
          {library ? 'Change library…' : 'Choose library…'}
        </button>
        <button type="button" className="btn" onClick={() => void openFolder()}>
          Open a project folder elsewhere…
        </button>
      </div>
    </>
  );
}

/** Project tree, new scene, location presets and project settings (hierarchy, naming, lens keys). */
const VOCAB_FIELDS: Array<[VocabKey, string]> = [
  ['shotTypes', 'Shot types'],
  ['characterStates', 'Character states (game)'],
  ['exitOutcomes', 'Exit outcomes (game)'],
  ['propCategories', 'Prop categories'],
  ['extraBehaviors', 'Extra behaviours'],
];

/** Old projects (or files moved by hand): offer to put every scene in its sequence folder, after a yes. */
function FileAllScenes() {
  const { project, scenes, fileAllScenes } = useProjectStore();
  const ask = useSceneStore((s) => s.ask);
  const n = project ? unfiledScenes(project, scenes).length : 0;
  if (n === 0) return null;
  return (
    <div className="btn-row">
      <span className="muted">
        {n} {n === 1 ? 'scene is' : 'scenes are'} outside {n === 1 ? 'its' : 'their'} sequence folder
      </span>
      <button
        type="button"
        className="btn"
        title="Move each scene file into the folder its act / sequence asks for (e.g. A01_SQ010/); names stay"
        onClick={() => ask({ message: `Move ${n} scene ${n === 1 ? 'file' : 'files'} into ${n === 1 ? 'its' : 'their'} sequence folder? Names stay; nothing is deleted.`, yes: 'File by sequence', run: () => void fileAllScenes() })}
      >
        File by sequence
      </button>
    </div>
  );
}

export function ProjectPanel() {
  const { project, scenes, presets, updateProject, saveAsPreset, renamePreset, archivePreset } = useProjectStore();
  const scene = useSceneStore((s) => s.history.present);
  const filePath = useSceneStore((s) => s.filePath);
  const [presetName, setPresetName] = useState('');

  if (!project) {
    return (
      <section className="project-panel" aria-label="Project">
        <div className="label">Project</div>
        <p className="muted">A project is a folder: project.json + .blk scene files. Diffs well in git and Perforce.</p>
        <ProjectStart />
        {!canOpenFolders() && <p className="warn">This browser cannot open folders — use the desktop app, Chrome or Edge. In Brave, turn on brave://flags/#file-system-access-api and restart.</p>}
        {filePath && <VersionHistory key={scene.id} />}
      </section>
    );
  }

  const unknown = unknownTemplateKeys(project);

  return (
    <section className="project-panel" aria-label="Project">
      <div className="label">Project</div>
      <CommitInput value={project.name} label="Project name" onCommit={(name) => name && void updateProject((p) => ({ ...p, name }))} />
      <Tree node={projectTree(project, scenes)} depth={0} />
      {scenes.length === 0 && <p className="muted">No scenes in the folder yet. Create the first one below.</p>}
      <FileAllScenes />

      <CurrentScene levels={project.hierarchy} />
      <NewScene levels={project.hierarchy} />

      <details className="section">
        <summary className="label">Location presets · save the current scene as one</summary>
        <div className="btn-row">
          <input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="Preset name" aria-label="Preset name" />
          <button
            type="button"
            className="btn"
            disabled={!presetName.trim()}
            onClick={() => {
              void saveAsPreset(presetName.trim());
              setPresetName('');
            }}
          >
            Save
          </button>
        </div>
        {presets.map((p) => (
          <div key={p.file} className="btn-row">
            <CommitInput value={p.scene.name} label={`Preset name (${p.file})`} onCommit={(name) => name && void renamePreset(p.file, name)} />
            <button type="button" className="btn" title={`Move ${p.file} to _archive/presets/ (restore it in Finder / Explorer)`} onClick={() => void archivePreset(p.file)}>
              Archive
            </button>
          </div>
        ))}
      </details>

      <Backdrops />

      <details className="section">
        <summary className="label">Project settings</summary>
        <label className="field">
          <span className="label">Type · replaces hierarchy and template</span>
          <select value={project.type} onChange={(e) => void updateProject((p) => setProjectType(p, e.target.value as typeof p.type))}>
            {PROJECT_TYPES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="field">
          <legend className="label">Hierarchy · label · key · prefix · digits</legend>
          {project.hierarchy.map((l, i) => (
            <div key={l.key} className="level-row">
              <CommitInput value={l.label} label={`Label ${l.key}`} onCommit={(label) => label && void updateProject((p) => updateLevel(p, i, { label }))} />
              <span className="mono muted" title="Key in template">{`{${l.key}}`}</span>
              <CommitInput className="mono" value={l.prefix ?? ''} label={`Prefix ${l.key}`} onCommit={(prefix) => void updateProject((p) => updateLevel(p, i, { prefix: prefix || undefined }))} />
              <CommitInput
                className="mono"
                value={l.pad ? String(l.pad) : ''}
                label={`Digits ${l.key}`}
                onCommit={(v) => {
                  const pad = Number(v);
                  if (v === '' || (Number.isInteger(pad) && pad >= 0 && pad <= 6)) void updateProject((p) => updateLevel(p, i, { pad: pad || undefined }));
                }}
              />
              <button type="button" className="btn" aria-label={`Move up ${l.label}`} disabled={i === 0} onClick={() => void updateProject((p) => moveLevel(p, i, -1))}>
                ↑
              </button>
              <button type="button" className="btn" aria-label={`Move down ${l.label}`} disabled={i === project.hierarchy.length - 1} onClick={() => void updateProject((p) => moveLevel(p, i, 1))}>
                ↓
              </button>
              <button type="button" className="btn" aria-label={`Delete ${l.label}`} onClick={() => void updateProject((p) => removeLevel(p, i))}>
                ✕
              </button>
            </div>
          ))}
          <CommitInput value="" label="New level" placeholder="+ Level (Enter)" onCommit={(label) => label && void updateProject((p) => addLevel(p, label))} />
        </fieldset>

        <label className="field">
          <span className="label">Naming template</span>
          <CommitInput className="mono" value={project.namingTemplate} label="Naming template" onCommit={(t) => t && void updateProject((p) => ({ ...p, namingTemplate: t }))} />
          <span className="mono muted">{scene.cameras.length > 0 ? shotName(project, scene, 0) : '— (no cameras in scene)'}</span>
          {unknown.length > 0 && <span className="warn">Unknown keys in template: {unknown.map((k) => `{${k}}`).join(' ')}</span>}
        </label>

        <fieldset className="field">
          <legend className="label">Lenses on keys 1–8 · mm</legend>
          <div className="lens-row">
            {project.quickLenses.map((f, i) => (
              <CommitInput
                key={i}
                className="mono"
                value={String(f)}
                label={`Key ${i + 1}`}
                onCommit={(v) => {
                  const focal = Number(v);
                  if (focal > 0) void updateProject((p) => setQuickLens(p, i, focal));
                }}
              />
            ))}
          </div>
        </fieldset>

        <label className="field">
          <span className="label">Fill lens keys from a set</span>
          <select
            value=""
            onChange={(e) => {
              const set = [...project.lensSets, ...LENS_SETS].find((l) => l.id === e.target.value);
              if (set) void updateProject((p) => ({ ...p, quickLenses: quickLensesFrom(set.focals) }));
            }}
          >
            <option value="">—</option>
            {[...project.lensSets, ...LENS_SETS.filter((l) => !project.lensSets.some((x) => x.id === l.id))].map((l) => (
              <option key={l.id} value={l.id}>
                {l.label} · {l.focals.join(' ')}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="field">
          <legend className="label">Sensors in this project</legend>
          <div className="column-grid">
            {SENSORS.map((x) => (
              <label key={x.id} className="check">
                <input type="checkbox" checked={project.sensors.some((s) => s.id === x.id)} onChange={(e) => void updateProject((p) => ({ ...p, sensors: toggleShipped(p.sensors, SENSORS, x.id, e.target.checked) }))} />
                {x.label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="field">
          <legend className="label">Rigs in this project · R cycles them</legend>
          <div className="column-grid">
            {RIGS.map((x) => (
              <label key={x.id} className="check">
                <input type="checkbox" checked={project.rigs.some((r) => r.id === x.id)} onChange={(e) => void updateProject((p) => ({ ...p, rigs: toggleShipped(p.rigs, RIGS, x.id, e.target.checked) }))} />
                {x.label}
              </label>
            ))}
          </div>
        </fieldset>

        <OwnList
          title="Own sensors · gate in mm (more modes below)"
          items={[]}
          fields={['Width mm', 'Height mm']}
          onAdd={(l, a, b) => void updateProject((p) => addOwnSensor(p, l, Number(a), Number(b)))}
          onRemove={() => {}}
        />
        <OwnSensors sensors={own(project.sensors)} update={(r) => void updateProject(r)} />
        <OwnList
          title="Own rigs · lens height in m"
          items={own(project.rigs).map((x) => ({ id: x.id, label: x.label, detail: `${x.heightMin}–${x.heightMax} m` }))}
          fields={['Min m', 'Max m']}
          onAdd={(l, a, b) => void updateProject((p) => addOwnRig(p, l, Number(a), Number(b || a)))}
          onRemove={(id) => void updateProject((p: Project) => removeOwn(p, 'rigs', id))}
        />
        <OwnList
          title="Own lens sets"
          items={own(project.lensSets).map((x) => ({ id: x.id, label: x.label, detail: `${x.focals.join(' ')}${x.squeeze !== 1 ? ` · ${x.squeeze}×` : ''}` }))}
          fields={['Focals: 18 25 35 50', 'Squeeze (1)']}
          onAdd={(l, a, b) => void updateProject((p) => addOwnLensSet(p, l, a, b ? Number(b) : 1))}
          onRemove={(id) => void updateProject((p: Project) => removeOwn(p, 'lensSets', id))}
        />

        <fieldset className="field">
          <legend className="label">Word lists · comma-separated</legend>
          {VOCAB_FIELDS.map(([key, label]) => (
            <label key={key} className="field">
              <span className="label">{label}</span>
              <CommitInput value={project.vocab[key].join(', ')} label={label} onCommit={(v) => void updateProject((p) => setVocab(p, key, v))} />
            </label>
          ))}
        </fieldset>
      </details>

      <details className="section">
        <summary className="label">Other project · new, open, recent</summary>
        <ProjectStart />
      </details>
    </section>
  );
}
