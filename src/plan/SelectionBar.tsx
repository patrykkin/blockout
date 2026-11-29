import type { CSSProperties, ReactNode } from 'react';
import { facePartnerInBeat } from '../model/playback';
import { nextRig, setLens } from '../model/camera';
import { edgeKey } from '../model/game';
import { coverageKey, deleteSelected, projectRigs, quickLenses, rollSelected } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useSceneStore } from '../store/sceneStore';
import { keyOf } from '../ui/commands';

/**
 * Keyboard-free versions of the selection shortcuts (Del, G, F, 1–8, R) for the selected object.
 * Shown above the selection on the plan, and as the long-press menu (with a title and extra items).
 */
export function SelectionBar({
  style,
  className = '',
  title,
  extra,
  only = false,
  onDone,
  onHover,
}: {
  style?: CSSProperties;
  className?: string;
  title?: string;
  /** Items for what was long-pressed (e.g. Remove key). */
  extra?: ReactNode;
  /** Show only `extra`: the press was on a path key or focus mark, not on the selected object. */
  only?: boolean;
  onDone?: () => void;
  /** Pointer over the bar or not (the plan keeps it open while you are using it). */
  onHover?: (over: boolean) => void;
}) {
  const id = useSceneStore((s) => s.selectedId);
  const scene = useSceneStore((s) => s.history.present);
  const apply = useSceneStore((s) => s.apply);
  useProjectStore((s) => s.project?.quickLenses); // re-render when the project's lens set changes
  const actor = only ? undefined : scene.actors.find((a) => a.id === id);
  const cam = only ? undefined : scene.cameras.find((c) => c.id === id);
  const selectedIds = useSceneStore((s) => s.selectedIds);
  const together = only ? 0 : scene.cameras.filter((c) => selectedIds.includes(c.id)).length;
  const done = (f: () => void) => () => {
    f();
    onDone?.();
  };
  if (!id && !extra) return null;
  return (
    <div className={`selection-bar ${className}`} style={style} role="toolbar" aria-label={title ?? 'Selection'} onPointerDown={(e) => e.stopPropagation()} onPointerEnter={() => onHover?.(true)} onPointerLeave={() => onHover?.(false)}>
      {title && <span className="selection-title label">{title}</span>}
      {extra}
      {actor && (
        <>
          <button className="btn" type="button" onClick={done(coverageKey)} title={`Coverage preset around this actor; again = next preset (${keyOf('coverage')})`}>
            Coverage<kbd>{keyOf('coverage')}</kbd>
          </button>
          <button className="btn" type="button" onClick={done(() => apply((s) => facePartnerInBeat(s, actor.id, useSceneStore.getState().activeBeatId)))} title={`Face the scene partner (${keyOf('face')})`}>
            Face<kbd>{keyOf('face')}</kbd>
          </button>
        </>
      )}
      {cam &&
        quickLenses().map((f, i) => (
          <button key={i} className="btn mono" type="button" aria-pressed={cam.lens.focal === f} onClick={done(() => apply((s) => setLens(s, cam.id, f)))} title={`${f} mm (${i + 1})`}>
            {f}
            <kbd>{keyOf(`lens.${i + 1}`)}</kbd>
          </button>
        ))}
      {cam && (
        <button className="btn" type="button" onClick={done(() => apply((s) => nextRig(s, cam.id, projectRigs())))} title={`Next rig (${keyOf('rig')})`}>
          Rig ›<kbd>{keyOf('rig')}</kbd>
        </button>
      )}
      {together > 1 && (
        <button className="btn" type="button" onClick={done(rollSelected)} title={`The ${together} selected cameras shoot at once: one setup on A, B, C cam`}>
          Roll together
        </button>
      )}
      {id && !only && !edgeKey(id) && (
        <button className="btn" type="button" onClick={done(deleteSelected)} title={`Delete (${keyOf('delete')})`}>
          Delete<kbd>{keyOf('delete')}</kbd>
        </button>
      )}
    </div>
  );
}
