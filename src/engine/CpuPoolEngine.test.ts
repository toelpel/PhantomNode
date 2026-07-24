import { describe, it, expect } from 'vitest';
import { CpuPoolEngine, WEIGHT_MAX } from './CpuPoolEngine';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('CpuPoolEngine.budgetFor', () => {
  it('is 1.0 at the baseline gateway', () => {
    expect(CpuPoolEngine.budgetFor(CpuPoolEngine.BASELINE_CPU)).toBeCloseTo(1);
  });

  it('grows with CPU capacity but stays compressive', () => {
    const base = CpuPoolEngine.budgetFor(2);
    const mid = CpuPoolEngine.budgetFor(16);
    const max = CpuPoolEngine.budgetFor(96);
    expect(mid).toBeGreaterThan(base);
    expect(max).toBeGreaterThan(mid);
    expect(max).toBeLessThan(6); // never runaway
  });

  it('is floored to a positive budget for a degenerate CPU', () => {
    expect(CpuPoolEngine.budgetFor(1)).toBeGreaterThan(0);
    expect(CpuPoolEngine.budgetFor(0)).toBeGreaterThan(0);
  });
});

describe('CpuPoolEngine.normalize', () => {
  it('turns any weights into priorities summing to 1', () => {
    expect(sum(CpuPoolEngine.normalize([1, 1, 1]))).toBeCloseTo(1);
    expect(sum(CpuPoolEngine.normalize([3, 1]))).toBeCloseTo(1);
    expect(sum(CpuPoolEngine.normalize([5, 2, 9, 1]))).toBeCloseTo(1);
  });

  it('splits evenly when all weights are zero', () => {
    expect(CpuPoolEngine.normalize([0, 0, 0, 0])).toEqual([0.25, 0.25, 0.25, 0.25]);
  });

  it('ignores negative junk weights', () => {
    const p = CpuPoolEngine.normalize([-3, 1]);
    expect(sum(p)).toBeCloseTo(1);
    expect(p[0]).toBe(0);
    expect(p[1]).toBe(1);
  });
});

describe('CpuPoolEngine.rates — the allocation invariant', () => {
  it('N equal-priority tasks each get ~budget/N', () => {
    const budget = 2.4;
    const r = CpuPoolEngine.rates([1, 1, 1], budget);
    r.forEach((x) => expect(x).toBeCloseTo(budget / 3));
  });

  it('total throughput is always exactly the budget, whatever the split', () => {
    const budget = 3.1;
    for (const w of [[1, 1], [5, 1], [2, 3, 7], [1, 1, 1, 1, 1]]) {
      expect(sum(CpuPoolEngine.rates(w, budget))).toBeCloseTo(budget);
    }
  });

  it('reallocating rushes one task and starves the rest, budget conserved', () => {
    const budget = 2;
    const even = CpuPoolEngine.rates([1, 1, 1], budget);
    const skew = CpuPoolEngine.rates([WEIGHT_MAX, 1, 1], budget);
    expect(skew[0]).toBeGreaterThan(even[0]); // rushed
    expect(skew[1]).toBeLessThan(even[1]); // starved
    expect(skew[2]).toBeLessThan(even[2]);
    expect(sum(skew)).toBeCloseTo(budget); // still conserved
  });

  it('a lone task gets the whole budget (you can dump it all into one)', () => {
    expect(CpuPoolEngine.rates([1], 4.9)).toEqual([4.9]);
  });

  it('a bigger CPU makes the same split advance faster across the board', () => {
    const small = CpuPoolEngine.rates([1, 1], CpuPoolEngine.budgetFor(2));
    const big = CpuPoolEngine.rates([1, 1], CpuPoolEngine.budgetFor(32));
    expect(big[0]).toBeGreaterThan(small[0]);
    expect(big[1]).toBeGreaterThan(small[1]);
  });
});

describe('CpuPoolEngine.equalWeights', () => {
  it('gives N equal starting weights', () => {
    expect(CpuPoolEngine.equalWeights(3)).toEqual([1, 1, 1]);
  });
});
