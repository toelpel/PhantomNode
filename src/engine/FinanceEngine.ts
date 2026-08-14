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
 * the bill a RAM readout with rounding noise attached.
 *
 * Tuned fivefold in the balance pass (#306), where `npm run audit:finance`
 * measured the original set at 0.4–2.0% of income — rounding, not pressure.
 * The base charge deliberately did NOT move with them; see BASE_UPKEEP. The
 * test suite asserts monotonicity and bounds rather than pinning any figure,
 * which is what let this change land without editing a single assertion.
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
  cpuSlots: 130,
  cpuLevel: 110,
  // Lowest weight on the board because it has by far the most units (RAM runs
  // to 256 where gpu runs to a handful) — but still above the rounding floor.
  ramGb: 6,
  modemSpeed: 70,
  encryption: 90,
  scanner: 60,
  sensor: 80,
  gpu: 150,
  // Cosmetic by design (ADR-0001) — it gates nothing, so it costs the least to
  // run. It is not free, because a card in the board still draws power.
  soundcard: 30,
  motion: 50,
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

  /**
   * The standing charge, owed before a single upgrade is bought — and
   * deliberately NOT scaled with the weights above.
   *
   * The balance pass (#306) raised the hardware weights fivefold and left this
   * where it was, on purpose. The two halves of the bill answer different
   * questions: the base is what a bare stolen box costs to keep on a rack, and
   * it must stay small enough that a player with no rig can wander the map,
   * follow an investigation, read a dossier or hunt an easter egg without the
   * meter chasing them. The weights are what a CHOICE costs to run, and those
   * are supposed to be felt.
   *
   * Scaling both would have put a stock board at ¢1,215 and four cycles of
   * runway, which buys pressure at the exact moment the game should be
   * teaching rather than charging.
   */
  BASE_UPKEEP: 120,

  /**
   * Ceiling on the rate, so a maxed rig is expensive rather than unpayable. A
   * running cost that can outrun every income source stops being pressure and
   * becomes a fail state with extra steps.
   *
   * Raised with the weights in #306. A ceiling that does not move with the
   * rate stops being a safety rail and becomes a CLAMP — it would flatten the
   * top of the hardware curve, removing the running-cost gradient exactly
   * where a big rig is supposed to read as a commitment. A maxed board bills
   * ~¢7,166, so this sits above it with room rather than on top of it.
   */
  MAX_UPKEEP: 12_000,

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
   * How many WHOLE extra cycles are already covered beyond the one running.
   * Zero during a normal cycle; one once a payment has been banked ahead.
   */
  cyclesPrepaid(tick: number, dueTick: number): number {
    if (dueTick <= tick) return 0;
    return Math.max(0, Math.ceil((dueTick - tick) / this.BILLING_PERIOD_TICKS) - 1);
  },

  /**
   * Cap on paying ahead.
   *
   * Settling early must never COST you the time you already hold — paying at
   * 3,800 of a 4,000 cycle used to reset the clock to 4,000 and quietly burn
   * the remaining 200, which punished exactly the prudence the mechanic wants
   * to reward. A payment now EXTENDS the due date by a full cycle instead.
   *
   * That opens a small arbitrage — prepay several cycles at today's cheap rate,
   * then install an expensive board and run it on pre-bought time — so paying
   * ahead is bounded. Three cycles is enough to be a real runway decision (a
   * good run insulates you against a dry spell) and small enough that the
   * saving is noise beside what the hardware itself costs.
   */
  MAX_PREPAID_CYCLES: 3,

  /** Whether another cycle may be banked ahead at `tick`. */
  canPrepay(tick: number, dueTick: number): boolean {
    return this.cyclesPrepaid(tick, dueTick) < this.MAX_PREPAID_CYCLES;
  },

  /**
   * The due date after paying one cycle. Counted from the EXISTING due date,
   * not from now — that is the whole fix: time already paid for is kept.
   */
  extendedDueTick(dueTick: number): number {
    return dueTick + this.BILLING_PERIOD_TICKS;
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

  /** What the level already installed on this axis contributes to the bill. */
  upkeepShareFor(hw: PlayerHardware, axis: keyof PlayerHardware): number {
    return Math.round(Math.max(0, hw[axis]) * AXIS_WEIGHT[axis]);
  },

  /**
   * The board after one level is ADDED — the mirror of `downgraded`, and the
   * same shape: RAM doubles because that is how it is bought, everything else
   * steps up by one, and neither goes past its cap. Pure.
   *
   * Exists so the shop can quote what a purchase does to the RUNNING cost
   * before the player commits. Buying a part used to show only its price,
   * which is half the bill.
   */
  upgraded(
    hw: PlayerHardware,
    axis: keyof PlayerHardware,
    caps: Record<keyof PlayerHardware, number>,
  ): PlayerHardware {
    const next = { ...hw };
    next[axis] =
      axis === 'ramGb'
        ? Math.min(caps.ramGb, hw.ramGb * 2)
        : Math.min(caps[axis], hw[axis] + 1);
    return next;
  },

  /**
   * How much the recurring bill rises if this axis is upgraded one step. Zero
   * at the cap, where there is nothing left to buy.
   *
   * Derived by differencing the rate rather than reading the weight table
   * directly: RAM doubles rather than increments, so its weight is not its
   * delta, and a quote taken from the weight would be wrong for exactly the
   * axis whose numbers are largest.
   */
  upkeepDeltaFor(
    hw: PlayerHardware,
    axis: keyof PlayerHardware,
    caps: Record<keyof PlayerHardware, number>,
  ): number {
    return this.upkeepFor(this.upgraded(hw, axis, caps)) - this.upkeepFor(hw);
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

  // ── Borrowing (#304) ────────────────────────────────────────────────────

  /**
   * Credits of headroom per point of credit rating. Uplink priced its loans
   * off exactly this shape (`maxcredit = currentLoan + creditrating × 100`).
   */
  CREDIT_PER_RATING: 900,

  /** Floor, so a brand-new agent can borrow something rather than nothing. */
  BASE_CREDIT_LIMIT: 3000,

  /**
   * Per-cycle interest by size of the outstanding principal. Bigger is worse,
   * always — borrowing large has to be a trade rather than obviously correct.
   * Boundaries are the principal at which the next tier starts.
   */
  RATE_TIERS: [
    { upTo: 10_000, rate: 0.03 },
    { upTo: 40_000, rate: 0.05 },
    { upTo: Infinity, rate: 0.08 },
  ] as { upTo: number; rate: number }[],

  /**
   * The bank's view of you, and deliberately more forgiving than everyone
   * else's: it is the HIGH-WATER MARK of your reputation and never falls.
   *
   * That single rule is what makes this a genuinely third axis — reputation
   * falls, heat decays, ethics swings, and the bank remembers your best year.
   * Mechanically it means an agent who has fallen from grace still has one
   * institution that will deal with them, which is exactly the situation where
   * a loan is an interesting offer rather than a formality.
   */
  ratchetCreditRating(previous: number, currentRating: number): number {
    return Math.max(previous, currentRating);
  },

  /** Total principal this standing supports, before existing debt. */
  creditLimit(creditRating: number): number {
    return this.BASE_CREDIT_LIMIT + Math.max(0, creditRating) * this.CREDIT_PER_RATING;
  },

  /**
   * What can still be drawn. An outstanding loan eats headroom rather than
   * being ignored, so the limit is on total exposure and not per-draw.
   */
  borrowableNow(creditRating: number, principal: number): number {
    return Math.max(0, this.creditLimit(creditRating) - Math.max(0, principal));
  },

  /**
   * Per-cycle rate for a given outstanding principal. Derived from the total
   * rather than stored per draw: borrowing more can push the WHOLE balance
   * into a worse tier, which is a real consequence and one sentence to explain.
   */
  rateFor(principal: number): number {
    const p = Math.max(0, principal);
    for (const tier of this.RATE_TIERS) {
      if (p <= tier.upTo) return tier.rate;
    }
    return this.RATE_TIERS[this.RATE_TIERS.length - 1]!.rate;
  },

  /** Interest added to the coming bill for carrying `principal`. */
  interestFor(principal: number): number {
    return Math.round(Math.max(0, principal) * this.rateFor(principal));
  },

  /**
   * What one cycle costs: the rack, plus interest on anything borrowed, plus
   * whatever is already late.
   *
   * Defined once because it is read in five places — the warning, the charge,
   * early settlement, the taskbar and the tests — and five independent sums are
   * how a label ends up disagreeing with the click beneath it. Takes the
   * hardware rather than reading a store, so a component that subscribes to
   * hardware re-renders when the figure moves.
   */
  billFor(hw: PlayerHardware, principal: number, arrears: number): number {
    return this.upkeepFor(hw) + this.interestFor(principal) + Math.max(0, arrears);
  },
};

