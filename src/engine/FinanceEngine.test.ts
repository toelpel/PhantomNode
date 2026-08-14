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

describe('FinanceEngine — default and repossession', () => {
  const STOCK: PlayerHardware = { ...BARE, cpuSlots: 2, cpuLevel: 1, ramGb: 4, modemSpeed: 1, encryption: 1, scanner: 1 };

  it('works through the board least load-bearing first', () => {
    // Everything upgraded: the cosmetic axis goes before the compute that
    // decides what you can run at all.
    const loaded: PlayerHardware = {
      cpuSlots: 6, cpuLevel: 4, ramGb: 64, modemSpeed: 4,
      encryption: 3, scanner: 3, sensor: 2, gpu: 2, soundcard: 2, motion: 2,
    };
    expect(FinanceEngine.nextRepossessionAxis(loaded, STOCK)).toBe('soundcard');
  });

  it('walks the whole order as each axis is stripped, and stops at the stock board', () => {
    let hw: PlayerHardware = {
      cpuSlots: 3, cpuLevel: 2, ramGb: 8, modemSpeed: 2,
      encryption: 2, scanner: 2, sensor: 1, gpu: 1, soundcard: 1, motion: 1,
    };
    const taken: string[] = [];
    for (let i = 0; i < 40; i++) {
      const axis = FinanceEngine.nextRepossessionAxis(hw, STOCK);
      if (axis === null) break;
      taken.push(axis);
      hw = FinanceEngine.downgraded(hw, axis, STOCK);
    }
    // Order is exactly the declared one, and it terminates on the stock board.
    expect(taken).toEqual([
      'soundcard', 'motion', 'sensor', 'scanner', 'encryption',
      'gpu', 'modemSpeed', 'ramGb', 'cpuLevel', 'cpuSlots',
    ]);
    expect(FinanceEngine.nextRepossessionAxis(hw, STOCK)).toBeNull();
    expect(hw).toEqual(STOCK);
  });

  it('never strips past the stock board — a machine that cannot hack is a fail state', () => {
    expect(FinanceEngine.nextRepossessionAxis(STOCK, STOCK)).toBeNull();
    // And a downgrade asked for anyway clamps rather than going under.
    expect(FinanceEngine.downgraded(STOCK, 'cpuSlots', STOCK).cpuSlots).toBe(STOCK.cpuSlots);
    expect(FinanceEngine.downgraded(STOCK, 'ramGb', STOCK).ramGb).toBe(STOCK.ramGb);
  });

  it('halves memory rather than decrementing it, because that is how it is bought', () => {
    expect(FinanceEngine.downgraded({ ...STOCK, ramGb: 64 }, 'ramGb', STOCK).ramGb).toBe(32);
  });

  it('does not mutate the board it is handed', () => {
    const hw = { ...STOCK, gpu: 3 };
    const before = JSON.stringify(hw);
    FinanceEngine.downgraded(hw, 'gpu', STOCK);
    FinanceEngine.nextRepossessionAxis(hw, STOCK);
    expect(JSON.stringify(hw)).toBe(before);
  });

  it('settles less than the part costs to buy back — the yard sells used', () => {
    const settled = FinanceEngine.settlementFor(10_000);
    expect(settled).toBeGreaterThan(0);
    expect(settled).toBeLessThan(10_000);
  });

  it('is monotone in the value of what was taken, and never negative', () => {
    expect(FinanceEngine.settlementFor(20_000)).toBeGreaterThan(FinanceEngine.settlementFor(10_000));
    expect(FinanceEngine.settlementFor(0)).toBe(0);
    expect(FinanceEngine.settlementFor(-500)).toBe(0);
  });

  it('gives at least one cycle of grace before anybody attends the rack', () => {
    expect(FinanceEngine.GRACE_CYCLES).toBeGreaterThanOrEqual(1);
  });

  it('covers every axis in the repossession order', () => {
    // A new axis that nobody can repossess would be a permanent safe harbour.
    expect([...FinanceEngine.REPOSSESSION_ORDER].sort()).toEqual([...HARDWARE_AXES].sort());
  });
});

describe('FinanceEngine — borrowing', () => {
  it('ratchets the credit rating and never lets it fall', () => {
    // Reputation rises AND falls; the bank remembers the best year.
    let cr = 0;
    for (const rating of [4, 11, 30, 12, 47, 5, 22]) {
      const next = FinanceEngine.ratchetCreditRating(cr, rating);
      expect(next).toBeGreaterThanOrEqual(cr);
      cr = next;
    }
    expect(cr).toBe(47);
  });

  it('gives a new agent a floor to borrow against', () => {
    expect(FinanceEngine.creditLimit(0)).toBeGreaterThan(0);
  });

  it('raises the limit with standing', () => {
    expect(FinanceEngine.creditLimit(40)).toBeGreaterThan(FinanceEngine.creditLimit(10));
  });

  it('counts an outstanding loan against the headroom rather than ignoring it', () => {
    const limit = FinanceEngine.creditLimit(20);
    expect(FinanceEngine.borrowableNow(20, 0)).toBe(limit);
    expect(FinanceEngine.borrowableNow(20, 1000)).toBe(limit - 1000);
    // Never negative, even carrying more than the limit allows.
    expect(FinanceEngine.borrowableNow(20, limit + 99_999)).toBe(0);
  });

  it('never gives a larger loan a better rate', () => {
    let previous = 0;
    for (const principal of [1, 5_000, 10_000, 10_001, 40_000, 40_001, 250_000]) {
      const rate = FinanceEngine.rateFor(principal);
      expect(rate).toBeGreaterThanOrEqual(previous);
      previous = rate;
    }
  });

  it('steps the rate up at each tier boundary, on both sides', () => {
    for (const tier of FinanceEngine.RATE_TIERS) {
      if (!Number.isFinite(tier.upTo)) continue;
      expect(FinanceEngine.rateFor(tier.upTo)).toBeLessThan(FinanceEngine.rateFor(tier.upTo + 1));
    }
  });

  it('charges interest that grows with what is carried, and nothing on nothing', () => {
    expect(FinanceEngine.interestFor(0)).toBe(0);
    expect(FinanceEngine.interestFor(-500)).toBe(0);
    expect(FinanceEngine.interestFor(20_000)).toBeGreaterThan(FinanceEngine.interestFor(5_000));
  });

  it('returns whole credits of interest', () => {
    expect(Number.isInteger(FinanceEngine.interestFor(7_777))).toBe(true);
  });
});

describe('FinanceEngine — quoting the running cost before the purchase', () => {
  const CAPS: Record<keyof PlayerHardware, number> = {
    cpuSlots: 12, cpuLevel: 8, ramGb: 256, modemSpeed: 8, encryption: 8,
    scanner: 5, sensor: 4, gpu: 6, soundcard: 4, motion: 3,
  };

  it('mirrors the downgrade: one step up, capped, without mutating the board', () => {
    const hw = { ...BARE, gpu: 2 };
    const before = JSON.stringify(hw);
    expect(FinanceEngine.upgraded(hw, 'gpu', CAPS).gpu).toBe(3);
    expect(JSON.stringify(hw)).toBe(before);
  });

  it('doubles memory rather than incrementing it, because that is how it is bought', () => {
    expect(FinanceEngine.upgraded({ ...BARE, ramGb: 8 }, 'ramGb', CAPS).ramGb).toBe(16);
  });

  it('never quotes past the cap', () => {
    const maxed = { ...BARE, gpu: CAPS.gpu, ramGb: CAPS.ramGb };
    expect(FinanceEngine.upgraded(maxed, 'gpu', CAPS).gpu).toBe(CAPS.gpu);
    expect(FinanceEngine.upgraded(maxed, 'ramGb', CAPS).ramGb).toBe(CAPS.ramGb);
    // Nothing left to buy means nothing more to pay.
    expect(FinanceEngine.upkeepDeltaFor(maxed, 'gpu', CAPS)).toBe(0);
  });

  it('quotes a positive rise for every axis that still has room', () => {
    // Quoted against a STOCK board rather than an empty one: memory doubles,
    // and doubling from zero is zero. The engine mirrors that deliberately —
    // `upgradeHardware` doubles too, so "fixing" it here would make the quote
    // disagree with what the purchase actually does, which is worse than an
    // unreachable edge case. The game never ships a 0 GB board.
    const stock = { ...BARE, cpuSlots: 2, cpuLevel: 1, ramGb: 4, modemSpeed: 1, encryption: 1, scanner: 1 };
    for (const axis of HARDWARE_AXES) {
      expect(FinanceEngine.upkeepDeltaFor(stock, axis, CAPS)).toBeGreaterThan(0);
    }
  });

  /**
   * The reason the delta is DIFFERENCED rather than read off the weight table:
   * memory doubles, so buying a level adds `current × weight`, not `weight`.
   * A quote taken from the weight would be wrong for exactly the axis whose
   * numbers are biggest — and wrong in the player's favour, which is worse.
   */
  it('is right for memory, where the weight is not the delta', () => {
    const hw = { ...BARE, ramGb: 32 };
    const naive = FinanceEngine.AXIS_WEIGHT.ramGb;
    const real = FinanceEngine.upkeepDeltaFor(hw, 'ramGb', CAPS);
    expect(real).toBeGreaterThan(naive);
    // 32 → 64 GB adds 32 GB of weight.
    expect(real).toBe(
      FinanceEngine.upkeepFor({ ...hw, ramGb: 64 }) - FinanceEngine.upkeepFor(hw),
    );
  });

  it('what the quote promises is what the bill charges', () => {
    // The whole point: buy the part, and the bill rises by exactly the quote.
    const hw = { ...BARE, cpuLevel: 2 };
    const quoted = FinanceEngine.upkeepDeltaFor(hw, 'cpuLevel', CAPS);
    const after = FinanceEngine.upgraded(hw, 'cpuLevel', CAPS);
    expect(FinanceEngine.upkeepFor(after)).toBe(FinanceEngine.upkeepFor(hw) + quoted);
  });

  it('attributes each axis a share of the bill that grows with its level', () => {
    expect(FinanceEngine.upkeepShareFor(BARE, 'gpu')).toBe(0);
    expect(FinanceEngine.upkeepShareFor({ ...BARE, gpu: 3 }, 'gpu')).toBeGreaterThan(
      FinanceEngine.upkeepShareFor({ ...BARE, gpu: 1 }, 'gpu'),
    );
  });
});

describe('FinanceEngine — paying ahead', () => {
  const P = FinanceEngine.BILLING_PERIOD_TICKS;

  it('counts nothing as prepaid during an ordinary cycle', () => {
    expect(FinanceEngine.cyclesPrepaid(0, P)).toBe(0);
    expect(FinanceEngine.cyclesPrepaid(P - 200, P)).toBe(0);
  });

  it('counts a banked cycle once the due date is more than one period out', () => {
    expect(FinanceEngine.cyclesPrepaid(0, P + 1)).toBe(1);
    expect(FinanceEngine.cyclesPrepaid(0, 2 * P)).toBe(1);
    expect(FinanceEngine.cyclesPrepaid(0, 3 * P)).toBe(2);
  });

  it('never reports a negative balance of time', () => {
    expect(FinanceEngine.cyclesPrepaid(9_000, 4_000)).toBe(0);
    expect(FinanceEngine.cyclesPrepaid(4_000, 4_000)).toBe(0);
  });

  /**
   * The bug this whole change exists for: settling at 3,800 of a 4,000 cycle
   * used to reset the clock to `now + 4,000` and burn the 200 ticks already
   * paid for. Extending from the DUE DATE keeps them.
   */
  it('adds a full cycle to the time already held rather than restarting it', () => {
    const due = 4_000;
    const payAt = 3_800;
    const extended = FinanceEngine.extendedDueTick(due);
    expect(extended).toBe(8_000);
    // Strictly better than the old behaviour, by exactly the time not burned.
    expect(FinanceEngine.ticksUntilDue(payAt, extended)).toBe(
      FinanceEngine.ticksUntilDue(payAt, FinanceEngine.nextDueTick(payAt)) + (due - payAt),
    );
  });

  it('is never worse to pay early than to pay late', () => {
    // For any moment inside the cycle, the coverage bought is the same length.
    const due = 4_000;
    for (const payAt of [0, 1_000, 2_500, 3_999]) {
      expect(FinanceEngine.extendedDueTick(due) - due).toBe(FinanceEngine.BILLING_PERIOD_TICKS);
      expect(FinanceEngine.ticksUntilDue(payAt, FinanceEngine.extendedDueTick(due))).toBe(
        due - payAt + FinanceEngine.BILLING_PERIOD_TICKS,
      );
    }
  });

  it('caps how far ahead the clock can be bought', () => {
    let due = P;
    for (let i = 0; i < FinanceEngine.MAX_PREPAID_CYCLES; i++) {
      expect(FinanceEngine.canPrepay(0, due)).toBe(true);
      due = FinanceEngine.extendedDueTick(due);
    }
    // Buying cheap cycles now and running an expensive board on them later is
    // the arbitrage the cap exists to bound.
    expect(FinanceEngine.canPrepay(0, due)).toBe(false);
  });
});
