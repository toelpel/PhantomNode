import { describe, it, expect } from 'vitest';
import { MasteryEngine } from './MasteryEngine';

describe('MasteryEngine.canAutopilot', () => {
  it('offers OUTCLASS when software dominates the target', () => {
    const e = MasteryEngine.canAutopilot({
      category: 'password_cracker',
      targetSecurity: 1,
      softwareVersion: 3,
    });
    expect(e.mode).toBe('outclass');
    expect(e.tracePenalty).toBe(0);
  });

  it('never lets mastery alone skip a minigame (the removed path)', () => {
    const e = MasteryEngine.canAutopilot({
      category: 'password_cracker',
      mastery: 100,
      targetSecurity: 2,
      softwareVersion: 1,
    });
    expect(e.mode).toBeNull();
    expect(e.unlockHint).toMatch(/outclass/i);
  });

  it('keeps mil-grade targets hand-flown', () => {
    const e = MasteryEngine.canAutopilot({
      category: 'password_cracker',
      targetSecurity: 5,
      softwareVersion: 9,
    });
    expect(e.mode).toBeNull();
  });
});

describe('MasteryEngine.sweetSpotBonus', () => {
  it('is zero at zero mastery and grows to the cap', () => {
    expect(MasteryEngine.sweetSpotBonus(0)).toBe(0);
    expect(MasteryEngine.sweetSpotBonus(100)).toBe(14);
    expect(MasteryEngine.sweetSpotBonus(50)).toBeGreaterThan(0);
    expect(MasteryEngine.sweetSpotBonus(50)).toBeLessThan(14);
  });

  it('clamps out-of-range mastery', () => {
    expect(MasteryEngine.sweetSpotBonus(-20)).toBe(0);
    expect(MasteryEngine.sweetSpotBonus(999)).toBe(14);
  });
});

describe('MasteryEngine.proxyPreSolveBonus', () => {
  it('pre-decodes one extra cipher position from 75 mastery up', () => {
    expect(MasteryEngine.proxyPreSolveBonus(0)).toBe(0);
    expect(MasteryEngine.proxyPreSolveBonus(74)).toBe(0);
    expect(MasteryEngine.proxyPreSolveBonus(75)).toBe(1);
    expect(MasteryEngine.proxyPreSolveBonus(100)).toBe(1);
  });
});

describe('MasteryEngine.gainForCompletion', () => {
  it('scales with security and doubles on a perfect run', () => {
    expect(MasteryEngine.gainForCompletion(1, false)).toBe(2);
    expect(MasteryEngine.gainForCompletion(1, true)).toBe(4);
    expect(MasteryEngine.gainForCompletion(5, false)).toBe(10);
  });
});

describe('MasteryEngine.applyGain', () => {
  it('clamps at the cap', () => {
    expect(MasteryEngine.applyGain(98, 10).next).toBe(100);
  });

  it('reports milestones newly crossed', () => {
    expect(MasteryEngine.applyGain(20, 10).crossed).toEqual([25]);
    expect(MasteryEngine.applyGain(90, 10).crossed).toEqual([95]);
    expect(MasteryEngine.applyGain(26, 3).crossed).toEqual([]);
  });
});
