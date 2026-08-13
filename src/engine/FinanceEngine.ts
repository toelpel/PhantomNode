import type { PlayerHardware } from '../types/player';

/**
 * Money with a time axis — the upkeep half (PRD #301, slice #302).
 *
 * Credits used to only ever accumulate, so after a few hours the balance stopped
 * being a source of tension and became a score. A gateway now costs something to
 * run, on a schedule the player can watch, which is what turns the economy from
 * a total into a flow.
 *
 * The rate scales with the RIG rather than being flat. A flat membership fee is
 * what Uplink's design notebook actually describes (Game Bible 1 p.63, "£100 per
 * month"), and it was rejected deliberately: a flat fee becomes meaningless the
 * moment income outgrows it, and scaling is what gives the exponential upgrade
 * curve its first counterforce. A big rig should read as a commitment, not a
 * trophy.
 *
 * Pure — no store access, no clock read, no RNG. The store drives the state
 * machine and the timers, exactly as LegalEngine/legalStore do.
 */

/**
 * The ten hardware axes, each with the credits-per-cycle it adds per level.
 *
 * Weighted rather than summed, because the axes are on wildly different scales:
 * `ramGb` runs to 256 while `gpu` runs to a handful, so a naive sum would make
 * the bill a RAM readout with rounding noise attached. The weights are a first
 * pass and are expected to move in the balance slice (#306) — which is why the
 * test suite asserts monotonicity and bounds rather than pinning any of them.
 *
 * An exhaustive Record, so adding an eleventh axis is a type error here rather
 * than a silently free upgrade. Phase 5.24's AssetKind maps are the precedent.
 *
 * **Every weight must be greater than 1.** The bill is rounded to whole credits,
 * so a weight of 1 or less lets two consecutive levels round to the same figure
 * — an upgrade you pay for and never see on the invoice, which is the silently-
 * free-upgrade bug wearing the other face. `ramGb` was drafted at 0.9 for scale
 * reasons and the per-axis monotonicity test caught it immediately; the fix is
 * the floor, not a looser assertion. Guarded by its own test so the balance pass
 * cannot reintroduce it.
 */
export const MIN_AXIS_WEIGHT = 1;

export const AXIS_WEIGHT: Record<keyof PlayerHardware, number> = {
  cpuSlots: 26,
  cpuLevel: 22,
  // Lowest weight on the board because it has by far the most units (RAM runs
  // to 256 where gpu runs to a handful) — but still above the rounding floor.
  ramGb: 1.2,
  modemSpeed: 14,
  encryption: 18,
  scanner: 12,
  sensor: 16,
  gpu: 30,
  // Cosmetic by design (ADR-0001) — it gates nothing, so it costs the least to
  // run. It is not free, because a card in the board still draws power.
  soundcard: 6,
  motion: 10,
};

/** Every axis name, for exhaustive iteration by callers and tests. */
export const HARDWARE_AXES = Object.keys(AXIS_WEIGHT) as (keyof PlayerHardware)[];

/**
 * The order creditors work through, least load-bearing FIRST.
 *
 * A bailiff takes the television before the tools. Cosmetic and instrument
 * axes go first (the sound card gates nothing but the music, ADR-0001; the
 * motion sensor and the traffic monitor gate information, never effect), then
 * the modifiers, and only at the end the compute that decides what you can run
 * at all. That ordering does three things at once: it makes an early default
 * survivable, it makes a late one genuinely frightening, and it means the
 * player can be shown exactly what goes next — the risk is weighed, not drawn.
 *
 * Deliberately a fixed list rather than "most valuable first". Creditors
 * maximising their recovery would open by taking the CPU, which is both the
 * least legible and the fastest way to strand somebody mid-career.
 */
export const REPOSSESSION_ORDER: (keyof PlayerHardware)[] = [
  'soundcard',
  'motion',
  'sensor',
  'scanner',
  'encryption',
  'gpu',
  'modemSpeed',
  'ramGb',
  'cpuLevel',
  'cpuSlots',
];

export const FinanceEngine = {
  AXIS_WEIGHT,
  HARDWARE_AXES,
  REPOSSESSION_ORDER,

  /**
   * Ticks between bills. Long on purpose: a long cycle with a big number reads
   * as an event, a short cycle with a small number reads as a leak, and this
   * feature is meant to create moments rather than drag. If the balance pass
   * finds it grinds, this is the first lever to reach for — before the rate.
   *
   * 1 tick = 1 in-game minute, so this is a bit under three in-game days.
   */
  BILLING_PERIOD_TICKS: 4000,

  /** How far ahead of the due tick the bill announces itself. */
  WARN_LEAD_TICKS: 600,

  /** The standing charge, owed before a single upgrade is bought. */
  BASE_UPKEEP: 120,

  /**
   * Ceiling on the rate, so a maxed rig is expensive rather than unpayable. A
   * running cost that can outrun every income source stops being pressure and
   * becomes a fail state with extra steps.
   */
  MAX_UPKEEP: 5000,

  /**
   * What running this hardware costs per billing cycle.
   *
   * Monotone in every axis — adding a level anywhere never lowers the bill — and
   * bounded above by MAX_UPKEEP. Both properties are asserted per-axis rather
   * than by example, because a weight table is exactly the kind of thing a
   * balance pass edits without re-deriving the consequences.
   */
  upkeepFor(hw: PlayerHardware): number {
    let sum = this.BASE_UPKEEP;
    for (const axis of HARDWARE_AXES) {
      // Negative levels are not a thing the game produces, but a save can be
      // hand-edited and a bill that PAYS you is a worse outcome than a clamp.
      sum += Math.max(0, hw[axis]) * AXIS_WEIGHT[axis];
    }
    return Math.min(this.MAX_UPKEEP, Math.round(sum));
  },

  /** The tick the next bill falls due, counted from `fromTick`. */
  nextDueTick(fromTick: number): number {
    return fromTick + this.BILLING_PERIOD_TICKS;
  },

  /**
   * Whether the bill should be announcing itself at `tick`. Read by the store,
   * which owns the one-shot flag — this only answers "are we inside the window".
   */
  isInWarnWindow(tick: number, dueTick: number): boolean {
    return tick >= dueTick - this.WARN_LEAD_TICKS && tick < dueTick;
  },

  /**
   * Ticks remaining until the bill lands. Floored at zero rather than going
   * negative, so a readout never shows a countdown running backwards past the
   * due date while the store catches up.
   */
  ticksUntilDue(tick: number, dueTick: number): number {
    return Math.max(0, dueTick - tick);
  },

  // ── Default (#303) ──────────────────────────────────────────────────────

  /**
   * Billing cycles a debt may stand before creditors come. One full cycle of
   * grace: a single bad job is survivable, a pattern is not.
   */
  GRACE_CYCLES: 1,

  /**
   * What a repossessed part settles, as a fraction of what it costs to buy
   * back. Creditors sell used, so defaulting is a poor way to clear a debt —
   * but it does clear some of it, which is what stops default from being pure
   * subtraction and "never borrow" from being the only correct play.
   */
  RESALE_FRACTION: 0.55,

  /**
   * The next axis creditors would take, or `null` once the board is already
   * stripped to `floor` — the stock gateway. They never strip past it: a
   * machine that cannot hack is a fail state, and default is meant to be a
   * setback.
   *
   * The floor is passed in rather than imported so this stays store-free; the
   * caller supplies the same DEFAULT_HARDWARE the game boots with, keeping one
   * authority for what a stock board is.
   */
  nextRepossessionAxis(
    hw: PlayerHardware,
    floor: PlayerHardware,
  ): keyof PlayerHardware | null {
    for (const axis of REPOSSESSION_ORDER) {
      if (hw[axis] > floor[axis]) return axis;
    }
    return null;
  },

  /**
   * The board after one level is taken. RAM halves because that is how it is
   * bought (the cost curve counts doublings), everything else steps down by
   * one. Never below the floor. Pure — returns a new object.
   */
  downgraded(
    hw: PlayerHardware,
    axis: keyof PlayerHardware,
    floor: PlayerHardware,
  ): PlayerHardware {
    const next = { ...hw };
    next[axis] =
      axis === 'ramGb'
        ? Math.max(floor.ramGb, Math.floor(hw.ramGb / 2))
        : Math.max(floor[axis], hw[axis] - 1);
    return next;
  },

  /** What taking a part worth `rebuyCost` knocks off the debt. */
  settlementFor(rebuyCost: number): number {
    return Math.max(0, Math.round(rebuyCost * this.RESALE_FRACTION));
  },
};

