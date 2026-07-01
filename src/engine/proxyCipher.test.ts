import { describe, it, expect } from 'vitest';
import { buildKey } from './proxyCipher';

describe('proxyCipher.buildKey (substitution cipher)', () => {
  const syms = ['▲', '◇', '■', '●', '◐', '✦'];

  it('never maps a glyph to itself (no free positions)', () => {
    const key = buildKey(syms);
    for (const s of syms) {
      expect(key[s]).not.toBe(s);
    }
  });

  it('is a bijection over the symbol set (every plaintext reachable)', () => {
    const key = buildKey(syms);
    const values = Object.values(key);
    expect(new Set(values).size).toBe(syms.length);
    expect([...values].sort()).toEqual([...syms].sort());
  });

  it('covers exactly the input glyphs', () => {
    const key = buildKey(syms);
    expect(Object.keys(key).sort()).toEqual([...syms].sort());
  });
});
