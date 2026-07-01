import { describe, it, expect } from 'vitest';
import { mulberry32, shortToken } from './rng';

describe('mulberry32', () => {
  it('is deterministic for a given seed', () => {
    const a = mulberry32(12345);
    const b = mulberry32(12345);
    const seqA = [a(), a(), a(), a()];
    const seqB = [b(), b(), b(), b()];
    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(a()).not.toBe(b());
  });

  it('always returns values in [0, 1)', () => {
    const rng = mulberry32(99);
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('handles seed 0 without collapsing to a constant', () => {
    const rng = mulberry32(0);
    const first = rng();
    const second = rng();
    expect(first).not.toBe(second);
  });
});

describe('shortToken', () => {
  it('is deterministic for a given seed', () => {
    expect(shortToken(42)).toBe(shortToken(42));
  });

  it('respects the requested length', () => {
    expect(shortToken(7, 5)).toHaveLength(5);
    expect(shortToken(7, 8)).toHaveLength(8);
    expect(shortToken(7, 1)).toHaveLength(1);
  });

  it('emits only base36 characters', () => {
    expect(shortToken(123456, 12)).toMatch(/^[0-9a-z]+$/);
  });

  it('varies with the seed', () => {
    expect(shortToken(1)).not.toBe(shortToken(2));
  });
});
