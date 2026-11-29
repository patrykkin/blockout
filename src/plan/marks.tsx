import type { CSSProperties } from 'react';
import type { Actor, Beat, EnvObject, Id, Level, Opening, PathKey, Transform, Wall } from '../model/types';
import { DEG } from '../model/optics';
import { arcLength, arcPoint, arcPoints, arcTangent } from '../model/arc';
import { openingSpan } from '../model/scene';
import { edgeTicks, isClosed } from '../model/walls';

export const place = (t: Transform) => `translate(${t.pos.x} ${t.pos.y}) rotate(${t.rot * DEG})`;
const pts = (list: Array<{ x: number; y: number }>) => list.map((p) => `${p.x},${p.y}`).join(' ');

/** Elevation label as on drawings: "+3,2", "-0,5". */
export const fmtElev = (m: number) => `${m >= 0 ? '+' : ''}${m.toFixed(1).replace('.', ',')}`;

function OpeningMark({ o, wall, cls }: { o: Opening; wall: Wall; cls: string }) {
  const s = openingSpan(wall, o);
  if (!s) return null;
  // Wide invisible band over the wall: the visible lines are too thin to hit comfortably.
  const hit = <line className="opening-hit" x1={s.start.x} y1={s.start.y} x2={s.end.x} y2={s.end.y} strokeWidth={Math.max(wall.thickness + 0.4, 0.5)} />;
  const cut = (
    <>
      {hit}
      <line className="opening-cut" x1={s.start.x} y1={s.start.y} x2={s.end.x} y2={s.end.y} strokeWidth={wall.thickness + 0.02} />
    </>
  );
  if (o.kind === 'window') {
    const k = wall.thickness / 4;
    return (
      <g data-id={o.id} className={cls}>
        {cut}
        {[-k, k].map((d) => (
          <line key={d} x1={s.start.x + s.inward.x * d} y1={s.start.y + s.inward.y * d} x2={s.end.x + s.inward.x * d} y2={s.end.y + s.inward.y * d} />
        ))}
      </g>
    );
  }
  if (o.kind === 'gate') return <g data-id={o.id} className={cls}>{cut}</g>;
  // Door: leaf from the hinge, opened 90° (open), 30° (ajar) or 0° (closed), plus swing arc.
  const atStart = o.hinge !== 'right';
  const hinge = atStart ? s.start : s.end;
  const other = atStart ? s.end : s.start;
  const along = atStart ? s.dir : { x: -s.dir.x, y: -s.dir.y };
  const n = o.swing === 'out' ? { x: -s.inward.x, y: -s.inward.y } : s.inward;
  const a = o.state === 'closed' ? 0 : o.state === 'ajar' ? Math.PI / 6 : Math.PI / 2;
  const tip = {
    x: hinge.x + (along.x * Math.cos(a) + n.x * Math.sin(a)) * o.width,
    y: hinge.y + (along.y * Math.cos(a) + n.y * Math.sin(a)) * o.width,
  };
  const cross = (tip.x - hinge.x) * (other.y - hinge.y) - (tip.y - hinge.y) * (other.x - hinge.x);
  const arc = `A${o.width} ${o.width} 0 0 ${cross > 0 ? 1 : 0} ${other.x} ${other.y}`;
  return (
    <g data-id={o.id} className={cls}>
      {cut}
      {a > 0 && <path className="hit" d={`M${hinge.x} ${hinge.y}L${tip.x} ${tip.y}${arc}Z`} />}
      <line x1={hinge.x} y1={hinge.y} x2={tip.x} y2={tip.y} />
      {a > 0 && <path d={`M${tip.x} ${tip.y}${arc}`} />}
    </g>
  );
}

/** One environment object. Structure is grey only (DESIGN.md). */
export function EnvMark({ e, walls, levels, cls }: { e: EnvObject; walls: Map<Id, Wall>; levels: Level[]; cls: (base: string, id: Id) => string }) {
  const locked = e.locked || undefined;
  const elev = (id: Id) => levels.find((l) => l.id === id)?.elevation ?? 0;
  switch (e.kind) {
    case 'wall':
      return (
        <g data-id={e.id} data-locked={locked} className={cls(`wall wall-${e.type}`, e.id)}>
          <polyline className="wall-line" points={pts(e.points)} strokeWidth={e.thickness} />
          {/* glass: a floor-coloured core turns the thick line into two thin ones */}
          {e.type === 'glass' && <polyline className="glass-core" points={pts(e.points)} strokeWidth={e.thickness * 0.5} />}
        </g>
      );
    case 'contour': {
      const p0 = e.points[0];
      return (
        <g data-id={e.id} data-locked={locked} className={cls('contour', e.id)}>
          <polyline className="hit-line" points={pts(e.points)} />
          <polyline className="contour-line" points={pts(e.points)} />
          {p0 && (
            <text className="label contour-label" x={p0.x} y={p0.y - 0.08}>
              {fmtElev(e.elevation)}
            </text>
          )}
        </g>
      );
    }
    case 'levelEdge':
      return (
        <g data-id={e.id} data-locked={locked} className={cls('level-edge', e.id)}>
          <polyline className="hit-line" points={pts(e.points)} />
          <polyline className="level-edge-line" points={pts(e.points)} />
          {edgeTicks(e.points, !!e.flip, 0.25, 0.12).map((t, i) => (
            <line key={i} className="level-edge-tick" x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} />
          ))}
        </g>
      );
    case 'door':
    case 'window':
    case 'gate': {
      const wall = walls.get(e.wallId);
      return wall ? <OpeningMark o={e} wall={wall} cls={cls('opening', e.id)} /> : null;
    }
    case 'note':
      return (
        <g data-id={e.id} data-locked={locked} className={cls('note', e.id)} transform={`translate(${e.transform.pos.x} ${e.transform.pos.y})`}>
          <circle className="hit" r={0.25} />
          <path className="note-mark" d="M-0.08 -0.1h0.16v0.12l-0.06 0.06h-0.1Z" />
          <text className="label note-text" x={0.14} y={0}>
            {e.text || 'Note'}
          </text>
        </g>
      );
    case 'object':
      return (
        <g data-id={e.id} data-locked={locked} className={cls('obj', e.id)} transform={place(e.transform)}>
          <rect x={-e.size.w / 2} y={-e.size.d / 2} width={e.size.w} height={e.size.d} />
        </g>
      );
    case 'stairs':
    case 'ramp': {
      const L = e.length;
      const W = e.width;
      const from = elev(e.levelId);
      const to = elev(e.toLevelId);
      const label = e.kind === 'stairs' ? `${fmtElev(from)} → ${fmtElev(to)} M` : `${Math.round((Math.abs(to - from) / L) * 100)} %`;
      return (
        <g data-id={e.id} data-locked={locked} className={cls('obj', e.id)} transform={`translate(${e.transform.pos.x} ${e.transform.pos.y})`}>
          <g transform={`rotate(${e.transform.rot * DEG})`}>
            <rect x={-L / 2} y={-W / 2} width={L} height={W} />
            {e.kind === 'stairs'
              ? Array.from({ length: e.steps - 1 }, (_, i) => {
                  const x = -L / 2 + ((i + 1) * L) / e.steps;
                  return <line key={i} x1={x} y1={-W / 2} x2={x} y2={W / 2} />;
                })
              : Array.from({ length: Math.max(1, Math.floor(L / 0.4)) }, (_, i) => {
                  const x = -L / 2 + 0.3 + i * 0.4;
                  return <path key={i} className="chevron" d={`M${x - 0.12} ${-W / 3}L${x} 0L${x - 0.12} ${W / 3}`} />;
                })}
            {/* "up" arrow, pointing toward the level it leads to */}
            <path className="up-arrow" d={`M${-L / 2 + 0.1} 0H${L / 2 - 0.1}M${L / 2 - 0.25} -0.1L${L / 2 - 0.1} 0L${L / 2 - 0.25} 0.1`} />
          </g>
          <text className="label struct-label" y={Math.max(L, W) / 2 + 0.1}>
            {label}
          </text>
        </g>
      );
    }
    case 'ladder':
      return (
        <g data-id={e.id} data-locked={locked} className={cls('obj', e.id)} transform={place(e.transform)}>
          <rect x={-0.15} y={-0.25} width={0.3} height={0.5} />
        </g>
      );
    case 'zone': {
      const pts = e.polygon.map((q) => `${q.x},${q.y}`).join(' ');
      const c = e.polygon.reduce((m, q) => ({ x: m.x + q.x / e.polygon.length, y: m.y + q.y / e.polygon.length }), { x: 0, y: 0 });
      return (
        <g data-id={e.id} data-locked={locked} className={cls(`zone zone-${e.zoneType}`, e.id)}>
          <polygon points={pts} />
          <text className="label game-label" x={c.x} y={c.y}>
            {e.zoneType.toUpperCase()} · {e.id}
          </text>
        </g>
      );
    }
    default:
      return null;
  }
}

/** Draggable vertex dots for the selected wall/contour. A closed outline shows its shared corner once. */
/** Corner handles (drag = move, Alt+click = remove) and a smaller one mid-segment (drag = insert a corner). */
export function VertexHandles({ points, hitR = 0.17, ring = false }: { points: Array<{ x: number; y: number }>; hitR?: number; ring?: boolean }) {
  const shown = isClosed(points) ? points.slice(0, -1) : points;
  // A zone's polygon closes implicitly, so it has one more segment (last point back to the first).
  const ends = ring ? [...points, points[0]!] : points;
  return (
    <g>
      {ends.slice(0, -1).map((p, i) => {
        const q = ends[i + 1]!;
        return (
          <g key={`m${i}`} data-mid={i} transform={`translate(${(p.x + q.x) / 2} ${(p.y + q.y) / 2})`}>
            <circle className="hit" r={hitR * 0.7} />
            <circle className="handle mid" r={0.045} />
          </g>
        );
      })}
      {shown.map((p, i) => (
        <g key={i} data-vertex={i} transform={`translate(${p.x} ${p.y})`}>
          <circle className="hit" r={hitR} />
          <circle className="handle" r={0.07} />
        </g>
      ))}
    </g>
  );
}

/** Dashed path through the actor's beat keys (bent segments as arcs), arrow at the end, beat number on each key. */
export function PathMark({ actor, beats, activeBeatId }: { actor: Pick<Actor, 'id' | 'name' | 'transform' | 'path'>; beats: Beat[]; activeBeatId: Id | null }) {
  const keys = actor.path ?? [];
  const last = keys.at(-1);
  const prev = keys.at(-2);
  const dir = last && prev ? arcTangent(prev.pos, last.pos, last.bend ?? 0, 1) : 0;
  // Each segment's points without its first one, so the joints are not repeated.
  const line = keys.flatMap((k, i) => (i ? arcPoints(keys[i - 1]!.pos, k.pos, k.bend ?? 0).slice(1) : [k.pos]));
  return (
    <g className="path">
      {keys.length > 1 && <polyline className="path-line" points={pts(line)} />}
      {last && prev && (
        <path
          className="path-arrow"
          d="M0 0L-0.16 -0.07L-0.16 0.07Z"
          transform={`translate(${last.pos.x - Math.cos(dir) * 0.08} ${last.pos.y - Math.sin(dir) * 0.08}) rotate(${dir * DEG})`}
        />
      )}
      {last && (last.pos.x !== actor.transform.pos.x || last.pos.y !== actor.transform.pos.y) && (
        // Name at the end of the walk, so a path that ends away from where the actor is shown still says whose it is.
        <text className="label path-name" x={last.pos.x} y={last.pos.y + 0.12}>
          {actor.name}
        </text>
      )}
      {keys.map((k) => (
        <g
          key={k.beatId}
          data-key={`${actor.id}|${k.beatId}`}
          className={k.beatId === activeBeatId ? 'path-key active' : 'path-key'}
          transform={`translate(${k.pos.x} ${k.pos.y})`}
        >
          <circle className="hit" r={0.18} />
          <circle r={0.06} />
          <text className="label key-label" y={-0.1}>
            {beats.find((b) => b.id === k.beatId)?.index ?? '?'}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Selected mover's bend handles, one in the middle of each segment: drag into an arc, Alt+click straightens.
 *  Drawn over people and cameras, so a short segment next to them can still be bent. */
export function BendHandles({ id, path }: { id: Id; path: PathKey[] }) {
  return (
    <g className="path">
      {path.slice(1).map((k, i) => {
        const a = path[i]!.pos;
        const m = arcPoint(a, k.pos, k.bend ?? 0, 0.5);
        // On a short segment the hit area shrinks, so both keys next to it stay grabbable.
        const r = Math.min(0.18, arcLength(a, k.pos, k.bend ?? 0) / 4);
        return (
          <g key={k.beatId} data-bend={`${id}|${k.beatId}`} className="path-bend" transform={`translate(${m.x} ${m.y})`}>
            <circle className="hit" r={r} />
            <rect x={-0.05} y={-0.05} width={0.1} height={0.1} />
          </g>
        );
      })}
    </g>
  );
}

/** A group's colour token as `--group` for its axis and label (CSS falls back to the default when unset). */
export const groupStyle = (color: string | undefined) => (color ? ({ '--group': `var(--grp-${color})` } as CSSProperties) : undefined);
