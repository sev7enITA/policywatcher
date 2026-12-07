import { describe, expect, it } from 'vitest';
import { compareCodeUnits } from '../stringOrder';
import { hasExactKeys } from '../objectKeys';

describe('stable comparison for serialized records', () => {
  it('orders strings by UTF-16 code units, including ties and surrogate pairs', () => {
    const values = ['\uE000', '😀', 'Å', 'Z', 'a', 'Z'];
    expect(values.sort(compareCodeUnits)).toEqual(['Z', 'Z', 'a', 'Å', '😀', '\uE000']);
    expect(compareCodeUnits('Å', 'Å')).toBe(0);
  });

  it('accepts enumerable own keys in any insertion order', () => {
    expect(hasExactKeys({ b: 2, a: 1 }, ['a', 'b'])).toBe(true);
    expect(hasExactKeys({ 'a,b': 0 }, ['a', 'b'])).toBe(false);
    expect(hasExactKeys({ a: 1, c: 2 }, ['a', 'b'])).toBe(false);
    expect(hasExactKeys({ a: 1 }, ['toString'])).toBe(false);
    for (const value of [null, 1, []]) expect(hasExactKeys(value, [])).toBe(false);
  });
});
