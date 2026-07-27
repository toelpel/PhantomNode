import { describe, it, expect } from 'vitest';
import {
  TraceReadout,
  TRACE_BAND_COUNT,
  TRACE_FIDELITY_MAX,
} from './TraceReadout';
import { SOFTWARE_CATALOG } from '../data/software';

const tool = (version: number) => ({ version });

describe('TraceReadout.fidelityFor', () => {
  it('no tracker owned reads as fidelity 0', () => {
    expect(TraceReadout.fidelityFor(undefined)).toBe(0);
    expect(TraceReadout.fidelityFor(null)).toBe(0);
  });

  it('maps tool version onto the tier', () => {
    expect(TraceReadout.fidelityFor(tool(1))).toBe(1);
    expect(TraceReadout.fidelityFor(tool(2))).toBe(2);
  });

  it('clamps above the catalogue instead of inventing a tier', () => {
    expect(TraceReadout.fidelityFor(tool(9))).toBe(TRACE_FIDELITY_MAX);
  });

  it('treats a nonsense version as no instrument', () => {
    expect(TraceReadout.fidelityFor(tool(0))).toBe(0);
    expect(TraceReadout.fidelityFor(tool(-3))).toBe(0);
    expect(TraceReadout.fidelityFor(tool(NaN))).toBe(0);
  });

  it('every Trace-Tracker in the catalogue resolves to a real tier', () => {
    const trackers = SOFTWARE_CATALOG.filter(
      (s) => s.category === 'trace_tracker',
    );
    expect(trackers.length).toBeGreaterThan(0);
    for (const t of trackers) {
      const f = TraceReadout.fidelityFor(t);
      expect(f).toBeGreaterThanOrEqual(1);
      expect(f).toBeLessThanOrEqual(TRACE_FIDELITY_MAX);
    }
    // The ladder must be reachable end to end — a top tier no SKU can buy is
    // the same dead-purchase defect in reverse.
    const best = Math.max(...trackers.map((t) => TraceReadout.fidelityFor(t)));
    expect(best).toBe(TRACE_FIDELITY_MAX);
  });
});

describe('TraceReadout.band', () => {
  it('is monotone over the full range', () => {
    let prev = -1;
    for (let p = 0; p <= 100; p += 1) {
      const idx = TraceReadout.band(p).index;
      expect(idx).toBeGreaterThanOrEqual(prev);
      prev = idx;
    }
  });

  it('spans every band and ends CRITICAL', () => {
    const seen = new Set<string>();
    for (let p = 0; p <= 100; p += 1) seen.add(TraceReadout.band(p).label);
    expect(seen.size).toBe(TRACE_BAND_COUNT);
    expect(TraceReadout.band(0).label).toBe('QUIET');
    expect(TraceReadout.band(100).label).toBe('CRITICAL');
  });

  it('flags danger only in the upper two bands', () => {
    expect(TraceReadout.band(10).danger).toBe(false);
    expect(TraceReadout.band(50).danger).toBe(false);
    expect(TraceReadout.band(70).danger).toBe(true);
    expect(TraceReadout.band(95).danger).toBe(true);
  });

  it('clamps out-of-range input rather than throwing', () => {
    expect(TraceReadout.band(-40).label).toBe('QUIET');
    expect(TraceReadout.band(9999).label).toBe('CRITICAL');
  });

  it('never leaks the exact bail threshold — 74 and 76 read the same', () => {
    // The 75% bail warning is a mechanical tripwire; an unaided reading must not
    // let the player find it by eye.
    expect(TraceReadout.band(74).label).toBe(TraceReadout.band(76).label);
  });
});

describe('TraceReadout gates', () => {
  it('withholds every digit at fidelity 0', () => {
    expect(TraceReadout.showsPercent(0)).toBe(false);
    expect(TraceReadout.showsRate(0)).toBe(false);
    expect(TraceReadout.showsEta(0)).toBe(false);
    expect(TraceReadout.showsHop(0)).toBe(false);
  });

  it('v1 buys the number, the rate and the ETA — but not the hop', () => {
    expect(TraceReadout.showsPercent(1)).toBe(true);
    expect(TraceReadout.showsRate(1)).toBe(true);
    expect(TraceReadout.showsEta(1)).toBe(true);
    expect(TraceReadout.showsHop(1)).toBe(false);
  });

  it('v2 buys the hop readout', () => {
    expect(TraceReadout.showsHop(2)).toBe(true);
  });
});

describe('TraceReadout.eta', () => {
  it('is null when the trace is not moving', () => {
    expect(TraceReadout.eta(40, 0)).toBeNull();
    expect(TraceReadout.eta(40, -1)).toBeNull();
  });

  it('counts the ticks to landfall, rounded up', () => {
    expect(TraceReadout.eta(50, 10)).toBe(5);
    expect(TraceReadout.eta(50, 3)).toBe(17);
  });

  it('is 0 once the trace is home', () => {
    expect(TraceReadout.eta(100, 5)).toBe(0);
  });

  it('shrinks as the rate climbs', () => {
    const slow = TraceReadout.eta(20, 1)!;
    const fast = TraceReadout.eta(20, 4)!;
    expect(fast).toBeLessThan(slow);
  });
});

describe('TraceReadout.displayFraction', () => {
  it('is exact at fidelity 1+', () => {
    expect(TraceReadout.displayFraction(37, 1)).toBeCloseTo(0.37);
    expect(TraceReadout.displayFraction(37, 2)).toBeCloseTo(0.37);
  });

  it('quantises to the band at fidelity 0 — the needle leaks nothing', () => {
    // Two values inside one band must draw identically, or the bar hands back
    // the precision the digits withhold.
    expect(TraceReadout.displayFraction(56, 0)).toBe(
      TraceReadout.displayFraction(79, 0),
    );
    expect(TraceReadout.displayFraction(10, 0)).toBe(1 / TRACE_BAND_COUNT);
    expect(TraceReadout.displayFraction(99, 0)).toBe(1);
  });

  it('stays monotone and bounded at fidelity 0', () => {
    let prev = -1;
    for (let p = 0; p <= 100; p += 1) {
      const f = TraceReadout.displayFraction(p, 0);
      expect(f).toBeGreaterThanOrEqual(prev);
      expect(f).toBeLessThanOrEqual(1);
      prev = f;
    }
  });
});

describe('TraceReadout.label', () => {
  it('prints the band word without an instrument', () => {
    expect(TraceReadout.label(12, 0)).toBe('QUIET');
    expect(TraceReadout.label(88, 0)).toBe('CRITICAL');
  });

  it('prints rounded digits with one', () => {
    expect(TraceReadout.label(12.4, 1)).toBe('12%');
    expect(TraceReadout.label(88.6, 2)).toBe('89%');
  });

  it('never prints a % sign at fidelity 0', () => {
    for (let p = 0; p <= 100; p += 7) {
      expect(TraceReadout.label(p, 0)).not.toContain('%');
    }
  });
});
