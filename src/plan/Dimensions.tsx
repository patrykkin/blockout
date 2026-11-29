import { formatMetres, legLength, pathLength, segmentLengths } from '../model/dimensions';
import type { Id, Scene, Vec2 } from '../model/types';

const mid = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Segment lengths of an outline, each next to its segment: `off` metres to the side so the text clears the wall. */
function SegmentLabels({ points, off, cls }: { points: Vec2[]; off: number; cls: string }) {
  return (
    <>
      {segmentLengths(points).map((len, i) => {
        if (len < 0.05) return null; // a doubled point, not a wall
        const a = points[i]!;
        const b = points[i + 1]!;
        const m = mid(a, b);
        // Unit normal of the segment; the label sits on one side of it.
        const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
        return (
          <text key={i} className={cls} x={m.x + n.x * off} y={m.y + n.y * off}>
            {formatMetres(len)}
          </text>
        );
      })}
    </>
  );
}

/**
 * The Dimensions view switch: wall segment lengths, the outline being drawn, how far the dragged actor walks,
 * and the distance between two selected actors. Metres with centimetres. Never takes pointer events.
 */
export function Dimensions(p: {
  /** The scene as drawn (posed at the beat, gesture applied). */
  shown: Scene;
  /** The same scene not posed: paths as stored, for walking distances. */
  edited: Scene;
  levelId: Id;
  /** Label size in metres (follows zoom like other plan labels). */
  label: number;
  draftLine: Vec2[];
  selectedIds: Id[];
  beatId: Id | null;
  /** The actor being dragged and where it stood when the drag began. */
  moving: { id: Id; from: Vec2 } | null;
}) {
  const off = p.label * 0.9;
  const actors = p.shown.actors.filter((a) => a.transform.levelId === p.levelId);
  const pair = p.selectedIds.length === 2 ? p.selectedIds.map((id) => actors.find((a) => a.id === id)) : [];
  const [a, b] = pair;
  const moved = p.moving && actors.find((x) => x.id === p.moving!.id);
  const stored = moved && p.edited.actors.find((x) => x.id === moved.id);
  let walk = '';
  if (moved && stored && p.moving) {
    const leg = p.beatId ? legLength(p.edited, stored, p.beatId) : 0;
    const total = pathLength(p.edited, stored);
    const at = moved.transform.pos;
    // No beat before this one to walk from: the distance of the drag itself.
    walk = leg > 0 ? formatMetres(leg) + (total > leg + 0.005 ? ` · path ${formatMetres(total)}` : '') : formatMetres(Math.hypot(at.x - p.moving.from.x, at.y - p.moving.from.y));
  }
  return (
    <g className="dims">
      {p.shown.environment.map((e) => (e.kind === 'wall' && e.levelId === p.levelId ? <SegmentLabels key={e.id} points={e.points} off={e.thickness / 2 + off} cls="label dim" /> : null))}
      {p.draftLine.length >= 2 && <SegmentLabels points={p.draftLine} off={off} cls="label dim" />}
      {a && b && (
        <>
          <line className="dim-line" x1={a.transform.pos.x} y1={a.transform.pos.y} x2={b.transform.pos.x} y2={b.transform.pos.y} />
          <text className="label dim move" {...mid(a.transform.pos, b.transform.pos)}>
            {formatMetres(Math.hypot(b.transform.pos.x - a.transform.pos.x, b.transform.pos.y - a.transform.pos.y))}
          </text>
        </>
      )}
      {moved && walk && (
        <text className="label dim move" x={moved.transform.pos.x} y={moved.transform.pos.y - p.label * 2.6}>
          {walk}
        </text>
      )}
    </g>
  );
}
