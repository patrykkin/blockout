import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { Choice, Id, QTE } from '../model/types';
import { totalSeconds, type BeatSpan } from '../model/timeline';
import { choiceLabel, qteLabel } from '../model/game';
import type { BeatMover } from '../model/playback';

/** Dots per block before "+n". */
const MAX_DOTS = 6;

/** 12.3 → "00:12.3" */
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/**
 * The scene's one beat bar: beats as blocks as long as their seconds, with a playhead. Click a block to pick
 * that beat (to edit it); drag along the bar to scrub (the plan follows); drag a block's right edge to change
 * that beat's length, its left edge to move its start (one undo step on release). QTEs sit in their beat as violet strips
 * (start at `at`, as wide as the window): click one to select it, drag it to change `at`. `before` / `after` hold play and new-beat buttons.
 */
/** Playback speeds the button cycles through. */
export const SPEEDS = [0.5, 1, 2];

export function Timeline({ spans, sec, activeBeatId, keys, movers, qtes = [], selectedId, onQtePick, onQteAt, onQteMenu, speed, onSpeed, onScrub, onPick, onBeatMenu, onDuration, onStart, previewStart, before, after }: {
  spans: BeatSpan[];
  sec: number;
  activeBeatId: Id | null;
  /** Beats where the selection has its own key: a mark at the beat's start. */
  keys: Id[];
  /** Who moves (or, for a light, changes) during each beat: a dot each, in its role colour. */
  movers: Map<Id, BeatMover[]>;
  /** QTEs to draw (game layer shown), each in its beat. */
  qtes?: (QTE | Choice)[];
  selectedId?: Id | null;
  onQtePick?: (id: Id) => void;
  /** A QTE dragged to `at` seconds into its beat. */
  onQteAt?: (id: Id, at: number) => void;
  /** Right-click on a QTE / Choice strip, at screen coordinates. */
  onQteMenu?: (id: Id, clientX: number, clientY: number) => void;
  speed: number;
  onSpeed: (speed: number) => void;
  onScrub: (sec: number) => void;
  /** A click (no drag) on a beat block. */
  onPick: (id: Id) => void;
  /** Right-click on a beat block, at screen coordinates and `at` seconds into the beat. */
  onBeatMenu: (id: Id, clientX: number, clientY: number, at: number) => void;
  onDuration: (id: Id, seconds: number) => void;
  onStart: (id: Id, seconds: number) => void;
  /** The spans as they will be after onStart(id, seconds), drawn while the start is dragged. */
  previewStart: (id: Id, seconds: number) => BeatSpan[];
  before?: ReactNode;
  after?: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  // Edge drag in progress: which edge of which beat, its value (length or start) and the bar's seconds-per-pixel when it started (the scale holds still).
  const [edge, setEdge] = useState<{ end: 'start' | 'end'; id: Id; d0: number; x0: number; perPx: number; d: number } | null>(null);
  // Press on a block: a click picks the beat, moving more than a few pixels turns it into a scrub.
  const press = useRef<{ x0: number; id: Id | null; scrubbing: boolean } | null>(null);
  // QTE drag in progress: its `at` then and now, and the bar's seconds-per-pixel.
  const [qdrag, setQdrag] = useState<{ id: Id; at0: number; x0: number; perPx: number; at: number } | null>(null);
  const k = edge ? spans.findIndex((x) => x.id === edge.id) : -1;
  // End drag: this beat gets longer and the later ones move. Start drag: the model's own result, so the beat in front stretches (or a gap opens) live.
  const shown = !edge
    ? spans
    : edge.end === 'start'
      ? previewStart(edge.id, edge.d)
      : spans.map((s, i) => ({ ...s, ...(i === k ? { duration: edge.d } : {}), start: s.start + (i > k ? edge.d - edge.d0 : 0) }));
  const total = Math.max(totalSeconds(edge ? spans : shown), 0.001);
  const pct = (s: number) => `${(Math.min(s, total) / total) * 100}%`;

  const secAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.min(Math.max(0, ((clientX - r.left) / r.width) * total), total);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const handle = (e.target as Element).closest('[data-edge]');
    const qte = qtes.find((q) => q.id === (e.target as Element).closest('[data-qte]')?.getAttribute('data-qte'));
    if (qte) {
      setQdrag({ id: qte.id, at0: qte.at, x0: e.clientX, perPx: total / track.current!.getBoundingClientRect().width, at: qte.at });
    } else if (handle) {
      const end = handle.getAttribute('data-end') === 'start' ? 'start' : 'end';
      const s = spans.find((x) => x.id === handle.getAttribute('data-edge'))!;
      const d0 = end === 'start' ? s.start : s.duration;
      setEdge({ end, id: s.id, d0, x0: e.clientX, perPx: total / track.current!.getBoundingClientRect().width, d: d0 });
    } else {
      const at = secAt(e.clientX);
      press.current = { x0: e.clientX, id: spans.find((s) => at >= s.start && at < s.start + s.duration)?.id ?? spans.at(-1)?.id ?? null, scrubbing: false };
    }
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (qdrag) {
      // Stays inside its beat.
      const beat = spans.find((x) => x.id === qtes.find((q) => q.id === qdrag.id)?.beatId);
      return setQdrag({ ...qdrag, at: Math.min(Math.max(0, qdrag.at0 + (e.clientX - qdrag.x0) * qdrag.perPx), beat?.duration ?? Infinity) });
    }
    if (edge) {
      const i = spans.findIndex((x) => x.id === edge.id);
      // A start never goes before the beat in front of it (setBeatStart clamps the same way).
      const min = edge.end === 'end' ? 0.2 : i > 0 ? spans[i - 1]!.start + 0.2 : 0;
      return setEdge({ ...edge, d: Math.max(min, edge.d0 + (e.clientX - edge.x0) * edge.perPx) });
    }
    const p = press.current;
    if (p && (p.scrubbing || Math.abs(e.clientX - p.x0) > 4)) {
      p.scrubbing = true;
      onScrub(secAt(e.clientX));
    }
  };
  const up = () => {
    if (qdrag) {
      const at = Math.round(qdrag.at * 10) / 10;
      if (Math.abs(at - qdrag.at0) >= 0.05) onQteAt?.(qdrag.id, at);
      else onQtePick?.(qdrag.id);
      setQdrag(null);
      return;
    }
    if (edge && Math.abs(edge.d - edge.d0) >= 0.05) (edge.end === 'start' ? onStart : onDuration)(edge.id, edge.d);
    setEdge(null);
    const p = press.current;
    press.current = null;
    if (p && !p.scrubbing && p.id) onPick(p.id);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 1 : 0.1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      onScrub(Math.min(Math.max(0, sec + (e.key === 'ArrowLeft' ? -step : step)), total));
    }
  };

  return (
    <div className="timeline" role="group" aria-label="Timeline">
      {before}
      <div
        ref={track}
        className="timeline-track"
        role="slider"
        tabIndex={0}
        aria-label="Scene time"
        aria-valuemin={0}
        aria-valuemax={Math.round(total * 10) / 10}
        aria-valuenow={Math.round(sec * 10) / 10}
        aria-valuetext={clock(sec)}
        title="Click a beat to edit it · drag along the bar to scrub · drag a beat's right edge to change its length, its left edge to move its start · ← → step 0.1 s (Shift 1 s)"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          setEdge(null);
          setQdrag(null);
          press.current = null;
        }}
        onKeyDown={key}
        onContextMenu={(e) => {
          e.preventDefault();
          const qteId = (e.target as Element).closest('[data-qte]')?.getAttribute('data-qte');
          if (qteId && onQteMenu) return onQteMenu(qteId, e.clientX, e.clientY);
          const at = secAt(e.clientX);
          const s = spans.find((x) => at >= x.start && at < x.start + x.duration) ?? spans.at(-1);
          if (s) onBeatMenu(s.id, e.clientX, e.clientY, Math.min(Math.max(0, at - s.start), s.duration));
        }}
      >
        {shown.map((s) => {
          const who = movers.get(s.id) ?? [];
          return (
          <div
            key={s.id}
            data-beat={s.id}
            className={s.id === activeBeatId ? 'timeline-beat active' : 'timeline-beat'}
            style={{ left: pct(s.start), width: pct(s.duration) }}
            aria-label={`B${s.index} ${s.label} · moving: ${who.map((m) => m.name).join(', ') || 'nobody'}`}
          >
            <span className="timeline-edge start" data-edge={s.id} data-end="start" title={`B${s.index} starts at ${s.start.toFixed(1)} s — drag to move`} />
            <span className="mono">B{s.index}</span>
            <span className="timeline-beat-name">{s.label}</span>
            {who.length > 0 && (
              <span className="timeline-movers" aria-hidden>
                {who.slice(0, MAX_DOTS).map((m) => (
                  <i key={m.id} className={m.kind} />
                ))}
                {who.length > MAX_DOTS && <span className="mono">+{who.length - MAX_DOTS}</span>}
              </span>
            )}
            <span className="timeline-edge" data-edge={s.id} title={`B${s.index}: ${s.duration.toFixed(1)} s — drag to change`} />
          </div>
          );
        })}
        {shown
          .filter((s) => keys.includes(s.id))
          .map((s) => (
            <span key={`key-${s.id}`} className="timeline-key" style={{ left: `max(4px, ${pct(s.start)})` }} title={`Key in B${s.index}`} />
          ))}
        {qtes.map((q) => {
          const b = shown.find((s) => s.id === q.beatId);
          if (!b) return null;
          const at = qdrag?.id === q.id ? qdrag.at : q.at;
          return (
            <span
              key={q.id}
              data-qte={q.id}
              className={q.id === selectedId ? 'timeline-qte selected' : 'timeline-qte'}
              style={{ left: pct(b.start + at), width: `max(10px, ${pct(Math.min(q.windowSeconds, total))})` }}
              title={`${'options' in q ? 'Choice' : 'QTE'} ${q.id}: ${'options' in q ? choiceLabel(q) : qteLabel(q)} at ${at.toFixed(1)} s into B${b.index}, ${q.windowSeconds} s window — click to select, drag to move`}
            >
              <span>{'options' in q ? choiceLabel(q) : qteLabel(q)}</span>
            </span>
          );
        })}
        <div className="timeline-head" style={{ left: pct(sec) }} />
      </div>
      {after}
      <button type="button" className="timeline-speed mono" title="Playback speed (click for the next)" onClick={() => onSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)}>
        {speed === 0.5 ? '½' : speed}×
      </button>
      <span className="timeline-clock mono">
        {clock(sec)} <span className="muted">/ {clock(total)}</span>
      </span>
    </div>
  );
}
