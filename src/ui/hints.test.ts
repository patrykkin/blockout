import { describe, expect, it } from 'vitest';
import { toolHint } from './hints';

describe('toolHint', () => {
  it('reads name · key — sentence', () => {
    expect(toolHint('Camera', 'C', 'Click floor to place, drag from an actor to aim')).toBe('Camera · C — Click floor to place, drag from an actor to aim');
  });
  it('drops the parts that are missing', () => {
    expect(toolHint('Camera', 'C')).toBe('Camera · C');
    expect(toolHint('Pan view', undefined, 'Drag to move the view')).toBe('Pan view — Drag to move the view');
    expect(toolHint('Level')).toBe('Level');
  });
});
