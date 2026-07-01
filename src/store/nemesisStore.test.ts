import { describe, it, expect } from 'vitest';
import {
  isHopMonitored,
  routeFamiliarityMultiplier,
  MONITOR_THRESHOLD,
} from './nemesisStore';

describe('isHopMonitored', () => {
  it('flags a hop only once it hits the monitor threshold', () => {
    expect(isHopMonitored('a', { a: MONITOR_THRESHOLD - 1 })).toBe(false);
    expect(isHopMonitored('a', { a: MONITOR_THRESHOLD })).toBe(true);
    expect(isHopMonitored('a', {})).toBe(false);
  });
});

describe('routeFamiliarityMultiplier', () => {
  it('is 1 for a fresh route (nothing worn yet)', () => {
    expect(routeFamiliarityMultiplier(['gateway', 'a', 'b'], {})).toBe(1);
  });

  it('ignores hops still under the threshold', () => {
    expect(
      routeFamiliarityMultiplier(['gateway', 'a'], { a: MONITOR_THRESHOLD - 1 }),
    ).toBe(1);
  });

  it('penalises a monitored hop', () => {
    const m = routeFamiliarityMultiplier(['gateway', 'a'], {
      a: MONITOR_THRESHOLD,
    });
    expect(m).toBeGreaterThan(1);
  });

  it('penalises an over-used hop more than a just-monitored one', () => {
    const just = routeFamiliarityMultiplier(['gateway', 'a'], {
      a: MONITOR_THRESHOLD,
    });
    const worn = routeFamiliarityMultiplier(['gateway', 'a'], {
      a: MONITOR_THRESHOLD + 10,
    });
    expect(worn).toBeGreaterThan(just);
  });

  it('never counts the gateway itself', () => {
    expect(
      routeFamiliarityMultiplier(['gateway', 'a'], { gateway: 99, a: 0 }),
    ).toBe(1);
  });

  it('stacks across monitored hops but caps the total', () => {
    const heavy = routeFamiliarityMultiplier(
      ['gateway', 'a', 'b', 'c', 'd', 'e'],
      { a: 20, b: 20, c: 20, d: 20, e: 20 },
    );
    expect(heavy).toBeLessThanOrEqual(1.8);
    expect(heavy).toBeGreaterThan(1.5);
  });
});
