import { describe, it, expect } from 'vitest';
import { ExfilEngine } from './ExfilEngine';
import { TraceEngine } from './TraceEngine';

describe('ExfilEngine.durationTicks', () => {
  it('scales with file size — a fatter file takes longer to pull', () => {
    const small = ExfilEngine.durationTicks(500, 1);
    const mid = ExfilEngine.durationTicks(20000, 1);
    const big = ExfilEngine.durationTicks(60000, 1);
    expect(small).toBeLessThan(mid);
    expect(mid).toBeLessThan(big);
  });

  it('a tiny file still takes at least one tick', () => {
    expect(ExfilEngine.durationTicks(1, 1)).toBe(1);
    expect(ExfilEngine.durationTicks(0, 8)).toBe(1);
  });

  it('a full-disk dump is bounded by the cap, never a soft lock', () => {
    expect(ExfilEngine.durationTicks(1_800_000, 1)).toBe(ExfilEngine.DURATION_CAP);
    expect(ExfilEngine.durationTicks(500_000, 1)).toBeLessThanOrEqual(ExfilEngine.DURATION_CAP);
  });

  it('a faster modem pulls the same file in fewer ticks', () => {
    const slow = ExfilEngine.durationTicks(40000, 1);
    const fast = ExfilEngine.durationTicks(40000, 8);
    expect(fast).toBeLessThan(slow);
  });

  it('a maxed modem roughly halves the wire time (~doubles the haul)', () => {
    // In the un-capped, un-floored middle of the range the ratio tracks the
    // modem transfer factor (~0.5 at the top), so exposure ~halves.
    const size = 40000;
    const slow = ExfilEngine.durationTicks(size, 1);
    const fast = ExfilEngine.durationTicks(size, 8);
    const factor = TraceEngine.modemTransferFactor(8); // ~0.505
    expect(fast / slow).toBeGreaterThan(factor - 0.15);
    expect(fast / slow).toBeLessThan(factor + 0.15);
  });
});

describe('ExfilEngine — trace accrues over the transfer, not as one spike', () => {
  it('total trace is the per-tick cost times the duration', () => {
    const modem = 1;
    for (const size of [500, 20000, 60000]) {
      const ticks = ExfilEngine.durationTicks(size, modem);
      expect(ExfilEngine.totalTrace(size, modem)).toBeCloseTo(
        ExfilEngine.tracePerTick() * ticks,
      );
    }
  });

  it('a bigger file costs more total trace (exposure), a faster modem less', () => {
    expect(ExfilEngine.totalTrace(60000, 1)).toBeGreaterThan(
      ExfilEngine.totalTrace(2000, 1),
    );
    expect(ExfilEngine.totalTrace(40000, 8)).toBeLessThan(
      ExfilEngine.totalTrace(40000, 1),
    );
  });

  it('the per-tick trace is a positive constant', () => {
    expect(ExfilEngine.tracePerTick()).toBeGreaterThan(0);
  });
});
