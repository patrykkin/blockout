import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useDismiss } from '../plan/ContextMenu';
import { useProjectStore } from '../store/projectStore';
import { useSceneStore } from '../store/sceneStore';
import { NewSceneForm } from './ProjectPanel';
import { PROJECT_TYPES, UNTITLED_PROJECT } from '../model/project';
import type { ProjectType } from '../model/types';

type At = { top: number; left: number };

/** Top-bar dropdown button; the menu opens fixed under it (the top bar scrolls sideways and would clip it). */
function MenuButton({ label, title, children }: { label: ReactNode; title: string; children: (close: () => void, at: At) => ReactNode }) {
  const [open, setOpen] = useState<At | null>(null);
  const close = useCallback(() => setOpen(null), []);
  return (
    <span className="menu-anchor menu">
      <button
        type="button"
        className="btn"
        aria-haspopup="menu"
        aria-expanded={!!open}
        title={title}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setOpen(open ? null : { top: r.bottom + 6, left: Math.min(r.left, window.innerWidth - 300) });
        }}
      >
        <span className="menu-label">{label}</span>
        <span aria-hidden>▾</span>
      </button>
      {open && children(close, open)}
    </span>
  );
}

/** Project ▾: every project in the library, a new one there, and where the library is. */
export function ProjectMenu() {
  const project = useProjectStore((s) => s.project);
  return (
    <MenuButton label={project?.name ?? 'Projects'} title="Projects in your library: switch, or make a new one">
      {(close, at) => <ProjectList at={at} onClose={close} />}
    </MenuButton>
  );
}

function ProjectList({ at, onClose }: { at: At; onClose: () => void }) {
  const { library, libraryProjects, dir, loadLibrary, chooseLibrary, openLibraryProject, createProject, openFolder } = useProjectStore();
  const [name, setName] = useState('');
  const [type, setType] = useState<ProjectType>('film');
  useDismiss(onClose);
  useEffect(() => void loadLibrary(), [loadLibrary]); // projects added outside (Finder, Perforce) show up
  const run = (f: () => Promise<unknown>) => () => {
    onClose();
    void f();
  };
  return (
    <div className="menu variant-menu" role="menu" aria-label="Projects" style={at}>
      {!library && <p className="menu-note">Pick the folder that holds all your projects (for example Documents/BLOCKOUT). BLOCKOUT lists them here from then on.</p>}
      {library && libraryProjects.length === 0 && <p className="menu-note muted">No projects in {library.name} yet.</p>}
      {libraryProjects.map((e) => (
        <button key={e.folder} type="button" role="menuitem" className="menu-item" aria-pressed={dir?.name === e.folder} title={e.folder} onClick={run(() => openLibraryProject(e.folder))}>
          {e.name}
        </button>
      ))}
      <div className="menu-field">
        <span className="label">New project{library ? ` in ${library.name}` : ''}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={UNTITLED_PROJECT} aria-label="Project name" />
        <select value={type} onChange={(e) => setType(e.target.value as ProjectType)} aria-label="Project type">
          {PROJECT_TYPES.map(([t, l]) => (
            <option key={t} value={t}>
              {l}
            </option>
          ))}
        </select>
        <button type="button" className="btn primary" onClick={run(() => createProject(name, type, 'exterior'))}>
          Create project
        </button>
      </div>
      <button type="button" role="menuitem" className="menu-item" title={library?.path ?? library?.name} onClick={run(chooseLibrary)}>
        {library ? 'Change library…' : 'Choose library…'}
      </button>
      <button type="button" role="menuitem" className="menu-item" onClick={run(openFolder)}>
        Open a project folder elsewhere…
      </button>
    </div>
  );
}

/** Scene ▾: the open project's scenes by folder (sequence); one click opens one. */
export function SceneMenu() {
  const project = useProjectStore((s) => s.project);
  const name = useSceneStore((s) => s.history.present.name);
  if (!project) return null;
  return (
    <MenuButton label={name} title="Scenes of this project, by sequence folder">
      {(close, at) => <SceneList at={at} onClose={close} />}
    </MenuButton>
  );
}

function SceneList({ at, onClose }: { at: At; onClose: () => void }) {
  const { project, scenes, currentFile, openScene } = useProjectStore();
  useDismiss(onClose);
  const folders = new Map<string, typeof scenes>();
  for (const e of [...scenes].sort((a, b) => a.file.localeCompare(b.file))) {
    const folder = e.file.split('/').slice(0, -1).join('/');
    folders.set(folder, [...(folders.get(folder) ?? []), e]);
  }
  return (
    <div className="menu variant-menu" role="menu" aria-label="Scenes" style={at}>
      {scenes.length === 0 && <p className="menu-note muted">No scenes yet. Make the first one below.</p>}
      {[...folders].map(([folder, list]) => (
        <div key={folder} className="menu-field">
          {folder && <span className="label mono">{folder}</span>}
          {list.map((e) => (
            <button
              key={e.file}
              type="button"
              role="menuitem"
              className="menu-item"
              aria-pressed={e.file === currentFile}
              title={e.file}
              onClick={() => {
                onClose();
                void openScene(e.file);
              }}
            >
              {e.scene.name} <span className="mono muted">{e.file.split('/').pop()!.replace(/\.blk$/i, '').replace(`${folder}_`, '')}</span>
            </button>
          ))}
        </div>
      ))}
      {project && (
        <div className="menu-field">
          <span className="label">New scene</span>
          <NewSceneForm levels={project.hierarchy} onCreate={onClose} />
        </div>
      )}
    </div>
  );
}
