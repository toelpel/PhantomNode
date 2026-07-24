import { describe, it, expect } from 'vitest';
import { MonitorEngine, MONITOR_CATCH_TRACE } from './MonitorEngine';

describe('MonitorEngine.slotTicks', () => {
  it('gives each service a slice of the ~60-tick sweep', () => {
    expect(MonitorEngine.slotTicks(4)).toBe(15);
    expect(MonitorEngine.slotTicks(3)).toBe(20);
    expect(MonitorEngine.slotTicks(1)).toBe(60);
  });

  it('shrinks the slot as N grows but never below the floor', () => {
    expect(MonitorEngine.slotTicks(5)).toBe(12);
    expect(MonitorEngine.slotTicks(60)).toBe(2); // floor holds
    expect(MonitorEngine.slotTicks(1000)).toBeGreaterThanOrEqual(2);
  });

  it('treats junk N as at least one service', () => {
    expect(MonitorEngine.slotTicks(0)).toBe(60);
    expect(MonitorEngine.slotTicks(-3)).toBe(60);
  });
});

describe('MonitorEngine.dwellTicks', () => {
  it('always leaves a gap — dwell is strictly under the slot', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 8, 10, 20]) {
      const slot = MonitorEngine.slotTicks(n);
      const dwell = MonitorEngine.dwellTicks(n);
      expect(dwell).toBeGreaterThanOrEqual(1);
      expect(dwell).toBeLessThan(slot);
    }
  });

  it('caps at the base dwell for roomy slots', () => {
    expect(MonitorEngine.dwellTicks(4)).toBe(8); // slot 15, cap 8
    expect(MonitorEngine.dwellTicks(3)).toBe(8);
  });

  it('shrinks the dwell when the slot gets tight', () => {
    // N=8 → slot round(60/8)=8 → dwell min(8, 7) = 7
    expect(MonitorEngine.dwellTicks(8)).toBe(7);
  });
});

describe('MonitorEngine.viewAt — rotation cadence', () => {
  it('advances one service per slot and wraps after a full sweep', () => {
    // N=4, slot=15: indices 0,1,2,3 then back to 0.
    expect(MonitorEngine.viewAt(0, 4).index).toBe(0);
    expect(MonitorEngine.viewAt(15, 4).index).toBe(1);
    expect(MonitorEngine.viewAt(30, 4).index).toBe(2);
    expect(MonitorEngine.viewAt(45, 4).index).toBe(3);
    expect(MonitorEngine.viewAt(60, 4).index).toBe(0); // wrapped
  });

  it('dwells at the start of each slot, then goes dark for the gap', () => {
    // N=4, slot=15, dwell=8: dangerous ticks 0..7, safe 8..14.
    expect(MonitorEngine.viewAt(0, 4).dwelling).toBe(true);
    expect(MonitorEngine.viewAt(7, 4).dwelling).toBe(true);
    expect(MonitorEngine.viewAt(8, 4).dwelling).toBe(false);
    expect(MonitorEngine.viewAt(14, 4).dwelling).toBe(false);
    expect(MonitorEngine.viewAt(15, 4).dwelling).toBe(true); // next slot's dwell
  });

  it('counts down the ticks until the beam shifts', () => {
    expect(MonitorEngine.viewAt(0, 4).ticksUntilShift).toBe(15);
    expect(MonitorEngine.viewAt(14, 4).ticksUntilShift).toBe(1);
    expect(MonitorEngine.viewAt(15, 4).ticksUntilShift).toBe(15);
  });

  it('cadence stays coherent under varying N', () => {
    for (const n of [1, 2, 3, 5, 6, 8]) {
      const slot = MonitorEngine.slotTicks(n);
      // At the top of service k's slot the beam is on k and dwelling.
      for (let k = 0; k < n; k++) {
        const v = MonitorEngine.viewAt(k * slot, n);
        expect(v.index).toBe(k);
        expect(v.dwelling).toBe(true);
      }
      // One tick before the wrap, the beam is on the last service.
      expect(MonitorEngine.viewAt(n * slot - 1, n).index).toBe(n - 1);
      // After a full sweep it is back on service 0.
      expect(MonitorEngine.viewAt(n * slot, n).index).toBe(0);
    }
  });
});

describe('MonitorEngine.catches', () => {
  it('catches iff the acted service is the one under an active dwell', () => {
    // N=4: service 1 is watched (and dwelling) during ticks 15..22.
    expect(MonitorEngine.catches(15, 1, 4)).toBe(true);
    expect(MonitorEngine.catches(22, 1, 4)).toBe(true);
    expect(MonitorEngine.catches(23, 1, 4)).toBe(false); // dwell ended
    expect(MonitorEngine.catches(15, 0, 4)).toBe(false); // wrong service
    expect(MonitorEngine.catches(15, 2, 4)).toBe(false);
  });

  it('never catches a service during its own slot gap', () => {
    // service 0's gap is ticks 8..14.
    for (let t = 8; t <= 14; t++) {
      expect(MonitorEngine.catches(t, 0, 4)).toBe(false);
    }
  });

  it('exposes a positive catch penalty', () => {
    expect(MONITOR_CATCH_TRACE).toBeGreaterThan(0);
  });
});

describe('MonitorEngine — independence from the Sentinel', () => {
  it('reads nothing but elapsed ticks and the service count', () => {
    // No confidence, no state object — the whole sweep is these two numbers,
    // so it can never desync from or feed the adaptive Sentinel.
    const a = MonitorEngine.viewAt(37, 5);
    const b = MonitorEngine.viewAt(37, 5);
    expect(a).toEqual(b); // deterministic, no hidden state
  });
});
