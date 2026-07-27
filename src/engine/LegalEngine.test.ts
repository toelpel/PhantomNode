import { describe, it, expect } from 'vitest';
import { LegalEngine, type LegalStage } from './LegalEngine';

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

describe('LegalEngine.proximityFor — the dial reads the case', () => {
  const step = (stage: LegalStage, ticksToRaid: number | null = null) =>
    LegalEngine.proximityFor({ stage, ticksToRaid });

  it('clear reads as nobody there', () => {
    expect(step('clear')).toBe(0);
    expect(LegalEngine.PROXIMITY_LABEL[step('clear')]).toBe('NOBODY NEAR');
  });

  it('climbs monotonically as the case advances', () => {
    const ladder = [
      step('clear'),
      step('warned'),
      step('fined'),
      step('raid', LegalEngine.RAID_COUNTDOWN_TICKS),
      step('raid', 0),
    ];
    for (let i = 1; i < ladder.length; i += 1) {
      expect(ladder[i]!).toBeGreaterThanOrEqual(ladder[i - 1]!);
    }
  });

  it('reaches the door only inside the last half of the raid countdown', () => {
    expect(step('raid', LegalEngine.RAID_COUNTDOWN_TICKS)).toBe(2);
    expect(step('raid', 1)).toBe(3);
    expect(step('raid', null)).toBe(3);
  });

  it('stays inside its four steps for every stage and countdown', () => {
    for (const stage of ['clear', 'warned', 'fined', 'raid'] as LegalStage[]) {
      for (const t of [null, 0, 1, 50, 100, 99999]) {
        const v = step(stage, t);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(LegalEngine.PROXIMITY_LABEL.length);
      }
    }
  });

  it('names every step in words, not only a colour', () => {
    for (const label of LegalEngine.PROXIMITY_LABEL) {
      expect(label.length).toBeGreaterThan(0);
    }
  });

  it('never mutates the case it reads', () => {
    const input = { stage: 'raid' as LegalStage, ticksToRaid: 40 };
    const snapshot = JSON.stringify(input);
    LegalEngine.proximityFor(input);
    LegalEngine.proximityFor(input);
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it('is a pure reading — the same case always reads the same', () => {
    expect(step('fined')).toBe(step('fined'));
    expect(step('raid', 30)).toBe(step('raid', 30));
  });
});
