import { describe, it, expect } from 'vitest';
import { LaunderEngine } from './LaunderEngine';

/**
 * The money-laundering curve (Casino heat sink, #242). The two load-bearing
 * rules: cleaning heat always costs a fee, and a single wash can never zero a
 * maxed heat bar (the per-visit cap). Pure, so testable with plain numbers.
 */
describe('LaunderEngine.quote', () => {
  it('charges a fee proportional to the volume washed', () => {
    const q = LaunderEngine.quote(10_000, 50);
    expect(q.fee).toBe(Math.round(10_000 * LaunderEngine.FEE_RATE));
    expect(q.fee).toBeGreaterThan(0);
  });

  it('cleans more heat for a larger wash', () => {
    const small = LaunderEngine.quote(1_000, 90);
    const big = LaunderEngine.quote(6_000, 90);
    expect(big.heatCleaned).toBeGreaterThan(small.heatCleaned);
  });

  it('never cleans more than the per-visit cap', () => {
    // A huge wash against a maxed bar is still capped.
    const q = LaunderEngine.quote(1_000_000, 100);
    expect(q.heatCleaned).toBe(LaunderEngine.PER_VISIT_CAP);
    expect(q.rawCleaned).toBeGreaterThan(LaunderEngine.PER_VISIT_CAP);
  });

  it('cannot zero a maxed heat bar in one visit', () => {
    const q = LaunderEngine.quote(1_000_000, 100);
    expect(100 - q.heatCleaned).toBeGreaterThan(0);
  });

  it('never cleans more heat than is on the bar', () => {
    const q = LaunderEngine.quote(1_000_000, 5);
    expect(q.heatCleaned).toBe(5);
  });

  it('cleans nothing with no heat, and quotes a non-negative fee', () => {
    const q = LaunderEngine.quote(5_000, 0);
    expect(q.heatCleaned).toBe(0);
    expect(q.fee).toBeGreaterThanOrEqual(0);
  });

  it('treats a non-positive amount as a no-op wash', () => {
    const q = LaunderEngine.quote(0, 50);
    expect(q.fee).toBe(0);
    expect(q.heatCleaned).toBe(0);
  });
});
