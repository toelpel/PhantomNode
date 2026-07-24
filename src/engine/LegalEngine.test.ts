import { describe, it, expect } from 'vitest';
import { LegalEngine } from './LegalEngine';

describe('LegalEngine', () => {
  it('scales the fine with severity', () => {
    expect(LegalEngine.fineAmount(1)).toBeGreaterThan(LegalEngine.fineAmount(0));
    expect(LegalEngine.fineAmount(-5)).toBe(LegalEngine.fineAmount(0)); // clamped
    expect(LegalEngine.fineAmount(9)).toBe(LegalEngine.fineAmount(1)); // clamped
  });

  it('shortens each stage fuse as severity rises, with a floor', () => {
    const base = LegalEngine.WARN_TO_FINE_TICKS;
    expect(LegalEngine.stageDelay(base, 1)).toBeLessThan(LegalEngine.stageDelay(base, 0));
    // Never collapses to nothing — there's always a reaction window.
    expect(LegalEngine.stageDelay(base, 1)).toBeGreaterThanOrEqual(Math.round(base * 0.4));
  });
});
