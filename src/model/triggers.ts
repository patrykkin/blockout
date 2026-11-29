/**
 * Trigger steps as plan marks (derived, never stored): volume steps number their zone,
 * look-at steps draw a sight line from the player to the target with the allowed angle either side.
 */
import type { Id, Scene, Vec2 } from './types';
import { findTransform } from './scene';
import { propTransform } from './props';

export type TriggerMark =
  | { kind: 'volume'; step: number; zoneId: Id }
  | { kind: 'lookAt'; step: number; from: Vec2; to: Vec2; halfAngle: number; seconds: number; levelId: Id };

export function triggerMarks(scene: Scene): TriggerMark[] {
  const g = scene.game;
  if (!g) return [];
  const player = scene.actors.find((a) => a.id === g.playerActorId);
  const posOf = (id: Id) => {
    const p = scene.props.find((x) => x.id === id);
    return p ? propTransform(scene, p) : findTransform(scene, id);
  };
  return g.trigger.flatMap((t, i): TriggerMark[] => {
    if (t.kind === 'volume') return [{ kind: 'volume', step: i + 1, zoneId: t.zoneId }];
    if (t.kind !== 'lookAt' || !player) return [];
    const to = posOf(t.targetId);
    if (!to || to.levelId !== player.transform.levelId) return [];
    return [{ kind: 'lookAt', step: i + 1, from: player.transform.pos, to: to.pos, halfAngle: (t.angleDeg * Math.PI) / 180, seconds: t.seconds, levelId: to.levelId }];
  });
}
