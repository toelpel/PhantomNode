import { describe, it, expect } from 'vitest';
import { FinanceEngine, HARDWARE_AXES, MIN_AXIS_WEIGHT } from './FinanceEngine';
import type { PlayerHardware } from '../types/player';

/**
 * The upkeep half of money-with-a-time-axis (PRD #301, slice #302).
 *
 * These assert PROPERTIES — monotonicity, ordering, bounds — rather than pinned
 * values, on purpose. The weight table is expected to move in the balance pass
 * (#306), and a suite that pins ¢-figures would turn red on every tuning change
 * and teach the next person to edit assertions instead of thinking.
 */

const BARE: PlayerHardware = {
  cpuSlots: 0,
  cpuLevel: 0,
  ramGb: 0,
  modemSpeed: 0,
  encryption: 0,
  scanner: 0,
  sensor: 0,
  gpu: 0,
  soundcard: 0,
  motion: 0,
};

describe('FinanceEngine.upkeepFor', () => {
  it('charges a standing rate even with nothing installed', () => {
    expect(FinanceEngine.upkeepFor(BARE)).toBe(FinanceEngine.BASE_UPKEEP);
  });

  // Exhaustive rather than exemplary: HARDWARE_AXES comes from the weight
  // Record, so an eleventh axis added later without a weight fails HERE rather
  // than shipping as a silently free upgrade.
  it.each(HARDWARE_AXES)('is strictly monotone in %s', (axis) => {
    let previous = FinanceEngine.upkeepFor(BARE);
    for (let level = 1; level <= 8; level++) {
      const rate = FinanceEngine.upkeepFor({ ...BARE, [axis]: level });
      expect(rate).toBeGreaterThan(previous);
      previous = rate;
    }
  });

  it('keeps every weight above the rounding floor', () => {
    // The bill rounds to whole credits, so a weight of 1 or less lets two
    // consecutive levels land on the same figure — an upgrade that costs the
    // player nothing to run and never appears on the invoice. The per-axis
    // monotonicity test above catches the symptom; this catches the cause, and
    // says why, so a balance pass does not quietly reintroduce it.
    for (const axis of HARDWARE_AXES) {
      expect(FinanceEngine.AXIS_WEIGHT[axis]).toBeGreaterThan(MIN_AXIS_WEIGHT);
    }
  });

  it('covers every axis in the weight table', () => {
    // Guards the other direction: a weight removed while the field survives.
    for (const axis of Object.keys(BARE) as (keyof PlayerHardware)[]) {
      expect(HARDWARE_AXES).toContain(axis);
    }
    expect(HARDWARE_AXES).toHaveLength(Object.keys(BARE).length);
  });

  it('is bounded above, so a maxed rig is expensive rather than unpayable', () => {
    const maxed: PlayerHardware = {
      cpuSlots: 99,
      cpuLevel: 99,
      ramGb: 4096,
      modemSpeed: 99,
      encryption: 99,
      scanner: 99,
      sensor: 99,
      gpu: 99,
      soundcard: 99,
      motion: 99,
    };
    expect(FinanceEngine.upkeepFor(maxed)).toBe(FinanceEngine.MAX_UPKEEP);
  });

  it('never pays the player, even for a hand-edited negative level', () => {
    expect(FinanceEngine.upkeepFor({ ...BARE, ramGb: -9999 })).toBe(FinanceEngine.BASE_UPKEEP);
  });

  it('does not mutate its input', () => {
    const hw = { ...BARE, cpuLevel: 3 };
    const before = JSON.stringify(hw);
    FinanceEngine.upkeepFor(hw);
    expect(JSON.stringify(hw)).toBe(before);
  });

  it('returns whole credits', () => {
    const rate = FinanceEngine.upkeepFor({ ...BARE, ramGb: 7 });
    expect(Number.isInteger(rate)).toBe(true);
  });
});

describe('FinanceEngine — the billing clock', () => {
  it('schedules the next bill a full period ahead', () => {
    expect(FinanceEngine.nextDueTick(1000)).toBe(1000 + FinanceEngine.BILLING_PERIOD_TICKS);
  });

  it('opens the warning window a lead-time before the bill, and closes it on the due tick', () => {
    const due = 5000;
    expect(FinanceEngine.isInWarnWindow(due - FinanceEngine.WARN_LEAD_TICKS - 1, due)).toBe(false);
    expect(FinanceEngine.isInWarnWindow(due - FinanceEngine.WARN_LEAD_TICKS, due)).toBe(true);
    expect(FinanceEngine.isInWarnWindow(due - 1, due)).toBe(true);
    // On the due tick the bill is being charged, not warned about.
    expect(FinanceEngine.isInWarnWindow(due, due)).toBe(false);
  });

  it('counts down to the bill and floors at zero rather than running backwards', () => {
    expect(FinanceEngine.ticksUntilDue(4900, 5000)).toBe(100);
    expect(FinanceEngine.ticksUntilDue(5000, 5000)).toBe(0);
    expect(FinanceEngine.ticksUntilDue(5200, 5000)).toBe(0);
  });

  it('warns with enough lead to actually act on it', () => {
    // A warning that arrives after most of the cycle has passed is not a
    // warning. Keep the lead a real fraction of the period.
    expect(FinanceEngine.WARN_LEAD_TICKS).toBeLessThan(FinanceEngine.BILLING_PERIOD_TICKS);
    expect(FinanceEngine.WARN_LEAD_TICKS).toBeGreaterThan(0);
  });
});
