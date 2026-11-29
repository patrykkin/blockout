import { describe, expect, it } from 'vitest';
import { triggerMarks } from './triggers';
import { addZone, updateGame } from './game';
import type { Scene } from './types';
import example from '../../examples/SC14_kitchen-night.blk?raw';

const scene = JSON.parse(example) as Scene;

describe('trigger marks', () => {
  it('numbers volume zones and draws look-at from the player to the target', () => {
    let s = addZone(scene, 'z1', 'l0', { x: 1, y: 1 }); // first zone = step 1 (volume)
    s = updateGame(s, { playerActorId: 'mara' });
    s = { ...s, game: { ...s.game!, trigger: [...s.game!.trigger, { kind: 'lookAt', targetId: 'p1', angleDeg: 15, seconds: 2 }] } };
    const marks = triggerMarks(s);
    expect(marks[0]).toEqual({ kind: 'volume', step: 1, zoneId: 'z1' });
    expect(marks[1]).toMatchObject({ kind: 'lookAt', step: 2, from: { x: 3.1, y: 3 }, seconds: 2 });
    expect(marks[1]!.kind === 'lookAt' && marks[1]!.halfAngle).toBeCloseTo(Math.PI / 12);
  });

  it('skips look-at without a player', () => {
    const s = addZone(scene, 'z1', 'l0', { x: 1, y: 1 });
    const t = { ...s, game: { ...s.game!, trigger: [{ kind: 'lookAt' as const, targetId: 'jonas', angleDeg: 10, seconds: 1 }] } };
    expect(triggerMarks(t)).toEqual([]);
  });
});
