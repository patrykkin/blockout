import { describe, expect, it } from 'vitest';
import { parseDecimal } from './fields';

describe('parseDecimal', () => {
  it('takes a dot or a comma', () => {
    expect(parseDecimal('1.4')).toBe(1.4);
    expect(parseDecimal(' 1,4 ')).toBe(1.4);
    expect(parseDecimal('-2,9')).toBe(-2.9);
  });

  it('gives NaN for empty or invalid input', () => {
    expect(parseDecimal('')).toBeNaN();
    expect(parseDecimal('abc')).toBeNaN();
  });
});
