import { EthicsEngine, ETHICS_RUNGS, type EthicsRung } from './EthicsEngine';
import type { Software } from '../types/player';

/**
 * What the darknet market will sell you, and at what price (#323).
 *
 * This is the half of the underground standing with teeth. A standing that
 * changes nothing is flavour; a standing that closes a door is a reputation.
 *
 * ## The rule this obeys
 *
 * **Gate access and price, never the effect.** A tool you own works exactly the
 * same whatever the scene thinks of you — the discipline `SensorEngine` and the
 * Trace-Tracker both hold, where what you buy is information and access and
 * never the mechanic underneath. Nothing already owned is touched by a fall in
 * standing either: the fence declines to sell you the *next* thing, they do not
 * come to your flat and take back the last one.
 *
 * ## Where the two gates sit, and why
 *
 * The scene's better work goes to people it trusts, so the trust a tool asks
 * for scales with its version:
 *
 * - **v1–v2 are sold to anybody.** The early game has to stay completable at
 *   the neutral rung; a new agent must never be locked out of the tools the
 *   first contracts need, and a standing that can strand a player is a
 *   difficulty setting rather than a reputation.
 * - **v3 needs you off the floor.** The low-end gate: at the bottom rungs the
 *   fence has heard what you did and will not hand you anything serious.
 * - **v4 needs you well-regarded.** The high-end gate, and the reason climbing
 *   is worth something — the best tools on the wire are not for sale to
 *   somebody the scene merely tolerates.
 *
 * Both directions of the ladder therefore buy something, which is the point:
 * a gate only at the bottom would make standing a punishment, and a gate only
 * at the top would make it a bonus.
 *
 * ## Price
 *
 * The fence prices reputations. Below the neutral rung you pay a premium — the
 * people upstream of them ask who handled a thing before they ask what it is —
 * and above it you get mates' rates. Deliberately asymmetric and much smaller
 * than the gates: money is the shallow half of this, and a discount that
 * competed with a contract payout would turn the ladder into an income stream.
 *
 * Pure: no store access, no clock, no RNG.
 */

/** The rung a tool of this version asks for. Absent → sold to anybody. */
export const MIN_RUNG_FOR_VERSION: Record<number, EthicsRung | undefined> = {
  1: undefined,
  2: undefined,
  3: 'Watched',
  4: 'Respected',
};

/** Premium per rung below the neutral middle. */
export const MARKUP_PER_RUNG = 0.08;
/** Discount per rung above it — smaller, on purpose. */
export const DISCOUNT_PER_RUNG = 0.03;

/**
 * What the fence says when they will not deal. In their voice, naming what
 * would change their mind — a refusal a player cannot read is indistinguishable
 * from a bug, and one that does not say what to do about it is worse.
 */
const REFUSALS: readonly ((rung: EthicsRung, needs: EthicsRung) => string)[] = [
  (rung, needs) =>
    `SHARD: I have it. I'm not selling it to you. The wire calls you ${rung}; come back when it calls you ${needs}.`,
  (rung, needs) =>
    `SHARD: Everything I move gets traced back to who handled it before. Right now that's somebody the wire calls ${rung}. Get yourself to ${needs} and we'll talk.`,
  (rung, needs) =>
    `SHARD: This one goes to people the scene vouches for. Nobody is vouching for ${rung}. ${needs} is the bar.`,
];

export interface VendorOffer {
  /** What this costs you — the only price any surface may show or charge. */
  price: number;
  /** Price multiplier the standing applied. 1 = the list price. */
  multiplier: number;
  /** Will the fence deal at all? */
  sellable: boolean;
  /** The rung this tool asks for, if it asks for one. */
  requiresRung?: EthicsRung;
  /** Why they will not deal, in their voice. Present exactly when refused. */
  refusal?: string;
}

export const VendorEngine = {
  MIN_RUNG_FOR_VERSION,
  MARKUP_PER_RUNG,
  DISCOUNT_PER_RUNG,

  /** The rung a tool asks for, or null if the fence sells it to anybody. */
  rungRequiredFor(tool: Software): EthicsRung | null {
    return MIN_RUNG_FOR_VERSION[tool.version] ?? null;
  },

  /**
   * What the standing does to a list price. Monotone: a better standing is
   * never quoted more than a worse one.
   */
  priceMultiplier(value: number): number {
    const delta = EthicsEngine.rungIndexFor(value) - EthicsEngine.NEUTRAL_RUNG_INDEX;
    const per = delta < 0 ? MARKUP_PER_RUNG : DISCOUNT_PER_RUNG;
    return +(1 - delta * per).toFixed(4);
  },

  /** What the fence will do about this tool, for somebody at this standing. */
  offerFor(tool: Software, value: number): VendorOffer {
    const multiplier = VendorEngine.priceMultiplier(value);
    const price = Math.max(1, Math.round(tool.price * multiplier));
    const needs = VendorEngine.rungRequiredFor(tool);
    if (!needs || EthicsEngine.atLeastRung(value, needs)) {
      return { price, multiplier, sellable: true, requiresRung: needs ?? undefined };
    }
    // The refusal is picked from the tool's id rather than at random, so a
    // vendor says the same thing about the same tool every time you look.
    const rung = EthicsEngine.rungFor(value);
    const i = [...tool.id].reduce((a, c) => a + c.charCodeAt(0), 0) % REFUSALS.length;
    return {
      price,
      multiplier,
      sellable: false,
      requiresRung: needs,
      refusal: REFUSALS[i]!(rung, needs),
    };
  },

  /**
   * How the shop describes what the standing is doing to prices — a name and a
   * direction, never the figure behind it (#321).
   */
  priceNoteFor(value: number): string {
    const m = VendorEngine.priceMultiplier(value);
    if (m > 1) return `they charge you more · ${EthicsEngine.rungFor(value)}`;
    if (m < 1) return `they cut you a price · ${EthicsEngine.rungFor(value)}`;
    return `list price · ${EthicsEngine.rungFor(value)}`;
  },

  /** Every rung that unlocks something, worst-first — for a shop's legend. */
  gateLadder(): { rung: EthicsRung; versions: number[] }[] {
    const byRung = new Map<EthicsRung, number[]>();
    for (const [v, rung] of Object.entries(MIN_RUNG_FOR_VERSION)) {
      if (!rung) continue;
      byRung.set(rung, [...(byRung.get(rung) ?? []), Number(v)]);
    }
    return [...byRung.entries()]
      .map(([rung, versions]) => ({ rung, versions: versions.sort((a, b) => a - b) }))
      .sort((a, b) => ETHICS_RUNGS.indexOf(a.rung) - ETHICS_RUNGS.indexOf(b.rung));
  },
};
