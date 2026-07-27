import { describe, it, expect } from 'vitest';
import { RivalEngine, RIVAL_CHANCE, CONTESTED_CHANCE, RIVAL_MIN_SECURITY } from './RivalEngine';

/**
 * `contested` (Uplink's npcpriority) BIASES rival assignment. The point is that
 * the board's marking is informative, so neither outcome may become impossible
 * for either kind of contract.
 */

const rate = (contested: boolean, securityLevel = 4, n = 400) => {
  let hits = 0;
  for (let i = 0; i < n; i += 1) {
    if (RivalEngine.shouldAssignRival({ id: `m-${i}`, securityLevel, contested }, 'seed')) {
      hits += 1;
    }
  }
  return hits / n;
};

describe('RivalEngine — contested contracts', () => {
  it('draws a rival more often when marked', () => {
    expect(rate(true)).toBeGreaterThan(rate(false));
  });

  it('lands near the two stated chances', () => {
    expect(rate(false)).toBeGreaterThan(RIVAL_CHANCE / 100 - 0.12);
    expect(rate(false)).toBeLessThan(RIVAL_CHANCE / 100 + 0.12);
    expect(rate(true)).toBeGreaterThan(CONTESTED_CHANCE / 100 - 0.12);
  });

  it('is a bias, not a guarantee — a marked contract can still be left alone', () => {
    expect(rate(true)).toBeLessThan(1);
  });

  it('an unmarked contract can still draw one', () => {
    expect(rate(false)).toBeGreaterThan(0);
  });

  it('stays deterministic per (mission, seed)', () => {
    const m = { id: 'fixed', securityLevel: 4, contested: true };
    const first = RivalEngine.shouldAssignRival(m, 'seed');
    for (let i = 0; i < 20; i += 1) {
      expect(RivalEngine.shouldAssignRival(m, 'seed')).toBe(first);
    }
  });

  it('never overrides the minimum-security floor', () => {
    for (let i = 0; i < 100; i += 1) {
      expect(
        RivalEngine.shouldAssignRival(
          { id: `soft-${i}`, securityLevel: RIVAL_MIN_SECURITY - 1, contested: true },
          'seed',
        ),
      ).toBe(false);
    }
  });

  it('treats a missing flag exactly as unmarked — no behaviour change for old saves', () => {
    for (let i = 0; i < 50; i += 1) {
      const m = { id: `m-${i}`, securityLevel: 4 };
      expect(RivalEngine.shouldAssignRival(m, 's')).toBe(
        RivalEngine.shouldAssignRival({ ...m, contested: false }, 's'),
      );
    }
  });
});
