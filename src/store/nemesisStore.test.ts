import { describe, it, expect, beforeEach } from 'vitest';
import {
  isHopMonitored,
  routeFamiliarityMultiplier,
  hopWear,
  hopTracePenalty,
  linkWear,
  linkKey,
  useNemesisStore,
  MONITOR_THRESHOLD,
} from './nemesisStore';

describe('isHopMonitored', () => {
  it('flags a hop only once it hits the monitor threshold', () => {
    expect(isHopMonitored('a', { a: MONITOR_THRESHOLD - 1 })).toBe(false);
    expect(isHopMonitored('a', { a: MONITOR_THRESHOLD })).toBe(true);
    expect(isHopMonitored('a', {})).toBe(false);
  });
});

describe('hopWear (the pre-threshold telegraph)', () => {
  it('is 0 for an unused hop and 1 exactly at the threshold', () => {
    expect(hopWear('a', {})).toBe(0);
    expect(hopWear('a', { a: MONITOR_THRESHOLD })).toBe(1);
  });

  it('rises on every reuse, so heat is visible before the penalty lands', () => {
    let prev = -1;
    for (let n = 0; n <= MONITOR_THRESHOLD + 2; n++) {
      const w = hopWear('a', { a: n });
      expect(w).toBeGreaterThan(prev);
      prev = w;
    }
    // ...while the penalty itself stays at zero right up to the threshold.
    expect(hopTracePenalty('a', { a: MONITOR_THRESHOLD - 1 })).toBe(0);
    expect(hopTracePenalty('a', { a: MONITOR_THRESHOLD })).toBeGreaterThan(0);
  });

  it('per-hop penalties sum into the route multiplier', () => {
    const h = { a: MONITOR_THRESHOLD, b: MONITOR_THRESHOLD + 4 };
    const route = ['gateway', 'a', 'b'];
    const summed =
      1 + hopTracePenalty('a', h) + hopTracePenalty('b', h);
    expect(routeFamiliarityMultiplier(route, h)).toBeCloseTo(summed, 6);
  });
});

describe('link wear', () => {
  it('keys a leg the same in both directions', () => {
    expect(linkKey('a', 'b')).toBe(linkKey('b', 'a'));
  });

  it('reads 0 for a leg never travelled', () => {
    expect(linkWear('a', 'b', {})).toBe(0);
  });

  it('scales the same way as hop wear', () => {
    const links = { [linkKey('a', 'b')]: MONITOR_THRESHOLD };
    expect(linkWear('a', 'b', links)).toBe(1);
    expect(linkWear('b', 'a', links)).toBe(1);
  });
});

describe('observeHack records nodes and legs', () => {
  beforeEach(() => {
    useNemesisStore.setState({ hopHistogram: {}, linkHistogram: {} });
  });

  it('counts every hop but the gateway, and every leg including the first', () => {
    useNemesisStore.getState().observeHack(['gateway', 'a', 'b']);
    const s = useNemesisStore.getState();
    expect(s.hopHistogram).toEqual({ a: 1, b: 1 });
    expect(s.linkHistogram).toEqual({
      [linkKey('gateway', 'a')]: 1,
      [linkKey('a', 'b')]: 1,
    });
  });

  it('accumulates across runs, and a reversed leg counts as the same wire', () => {
    useNemesisStore.getState().observeHack(['gateway', 'a', 'b']);
    useNemesisStore.getState().observeHack(['gateway', 'b', 'a']);
    const s = useNemesisStore.getState();
    expect(s.hopHistogram).toEqual({ a: 2, b: 2 });
    expect(s.linkHistogram[linkKey('a', 'b')]).toBe(2);
  });

  it('masked hops take no fingerprint wear, but the leg still counts', () => {
    useNemesisStore.getState().observeHack(['gateway', 'a', 'b'], ['a']);
    const s = useNemesisStore.getState();
    expect(s.hopHistogram).toEqual({ b: 1 });
    // You still travelled the wire — that's your habit, and it stays visible.
    expect(s.linkHistogram[linkKey('gateway', 'a')]).toBe(1);
  });

  it('reset clears the leg history too', () => {
    useNemesisStore.getState().observeHack(['gateway', 'a', 'b']);
    useNemesisStore.getState().reset();
    expect(useNemesisStore.getState().linkHistogram).toEqual({});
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
