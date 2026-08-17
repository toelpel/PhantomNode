import type { Faction, MissionType } from '../types/game';

/**
 * The underground's opinion of you — Uplink's Neuromancer rating, rebuilt.
 *
 * A per-verb standing that **never gates a mechanic**: it decides what the
 * scene will sell you, who will talk to you and how the season reads your
 * ending, and it never changes what a tool does once owned. Positive is the
 * scene's respect; negative is its contempt.
 *
 * ## Why this was rebuilt (#320)
 *
 * The first port copied Uplink's *negatives* faithfully and left out its ways
 * up. Measured before the rewrite: 13 of 14 verbs negative, mean −8.6 per
 * contract, a career of 200 mixed contracts landing near −1,625, and the store
 * action unclamped. That is not a ladder, it is a counter that only falls —
 * every rung above the bottom was unreachable, so there was nothing to name.
 *
 * ## The politics
 *
 * A signed table is a claim about what is admirable, and it has to be *a*
 * politics or the ladder means nothing. This one is drawn from this game's own
 * fiction rather than ported from 2001, and the previous owner states it in
 * the first mail the player ever reads — *"Stay independent for as long as you
 * can afford to."* Until now that line was atmosphere. It is the rule.
 *
 *   ADMIRED  — striking corporate infrastructure, taking corporate money,
 *              liberating what a corporation is sitting on, getting out clean.
 *   DESPISED — doing harm to an individual, and above all doing it as a
 *              corporation's instrument. Betraying another operator is the
 *              cardinal sin; framing an innocent is the ugliest verb available.
 *
 * ## Who benefits decides the sign
 *
 * The same act is not the same act. Clearing a criminal record is a favour
 * when an independent client asks and something else when VANCE does. So the
 * employer SCALES the delta rather than adding a term of its own:
 * corporate work has its credit cut and its damage amplified, independent work
 * counts as written.
 *
 * Independence itself pays **nothing**. A per-contract credit for staying
 * unaligned would make standing a function of time played — a participation
 * counter, which is exactly what stops a ladder meaning anything — and it
 * fights #153's intent that this axis be felt rather than optimised. The way
 * up is the acts.
 *
 * Pure: no store access, no clock, no RNG.
 */

/** Hard bounds. Symmetric, so neither end is easier to reach than the other. */
export const ETHICS_MIN = -100;
export const ETHICS_MAX = 100;

/**
 * What each verb says about you, before the employer is taken into account.
 *
 * An exhaustive `Record`, so a new `MissionType` is a type error here rather
 * than a silent zero — the same discipline as the AssetKind maps and the
 * hardware weight table. Figures are a first pass and are expected to move in
 * the judgement pass (#325); the SIGNS are the design and should not.
 */
export const ETHICS_DELTA: Record<MissionType, number> = {
  // ── Against corporate infrastructure — what the scene respects ──────────
  /** Taking a corporation's machine down. The loudest statement available. */
  sabotage: 10,
  /** Draining a corporate account. Robbing a bank is not robbing a person. */
  bank_transfer: 6,
  /** Liberating what a corporation was sitting on. */
  steal_file: 3,
  /** Getting inside a hardened corporate network and back out. Craft. */
  lan_infil: 2,

  // ── Against people — what it does not ───────────────────────────────────
  /** Editing somebody's paper life, whoever asked for it. */
  delete_record: -4,
  clear_record: -3,
  boost_transcript: -3,
  resurrect: -3,
  /** Following a person's money for a client. */
  trace_transfer: -5,
  /** A lie aimed at a named human being rather than at a machine. */
  phish: -6,
  /** Declaring a living person dead. */
  mark_deceased: -14,
  /** Putting something on a person that was not theirs. */
  plant_evidence: -16,
  /** Turning another operator over. The underground's cardinal sin. */
  trace_hacker: -22,
  /** Framing an innocent. The ugliest verb in the catalogue. */
  frame_user: -26,
};

/**
 * How the employer scales what an act is worth.
 *
 * Corporate work: credit halved — the scene discounts what you did because you
 * did it for a paymaster — and damage amplified, because a corporation's dirty
 * work against a person is the worst version of that act. Independent and
 * neutral work is the unscaled baseline; neither earns a bonus for existing.
 */
const CORPORATE_FACTIONS: Faction[] = ['helix', 'vance'];
export const CORPORATE_CREDIT_SCALE = 0.5;
export const CORPORATE_DAMAGE_SCALE = 1.5;

/**
 * The eleven rungs, worst first, with the neutral middle a fresh identity
 * starts on.
 *
 * Uplink's ladder topped out at "Revolutionary" rather than "Elite", and that
 * single word is why its rating meant something: the names state a worldview
 * instead of grading performance. These are ours — the scene respects somebody
 * who works for themselves and strikes upward, and has a vocabulary of
 * contempt for somebody who does a corporation's harm to individuals.
 *
 * **The number is never shown.** #153 hid this axis deliberately so it would be
 * a felt thing rather than a slider to optimise; naming it keeps that intent
 * only if the figure stays behind the curtain. Every display path takes a name
 * from here and nothing else.
 */
export const ETHICS_RUNGS = [
  'Beneath contempt',
  'Corporate asset',
  'Bought and paid for',
  'Untrustworthy',
  'Watched',
  'Unknown quantity',
  'Reliable',
  'Respected',
  'Independent',
  'Uncompromised',
  'Untouchable',
] as const;

export type EthicsRung = (typeof ETHICS_RUNGS)[number];

/**
 * A move from one rung to another — the event the scene remarks on (#327).
 *
 * Standing was the one consequence system in the game with no forewarning at
 * all: the Sentinel telegraphs a countermeasure a tick ahead, the legal ladder
 * announces every stage before it bites, the trace warns at 75%, and a player
 * could sink to where a vendor refuses to deal without a word being said. The
 * crossing carries the names on both sides, never the figure.
 */
export interface RungCrossing {
  direction: 'up' | 'down';
  from: EthicsRung;
  to: EthicsRung;
  /** Where the player now stands — the index into `ETHICS_RUNGS`. */
  toIndex: number;
}

/** The rung a fresh identity starts on — the middle of the ladder. */
export const NEUTRAL_RUNG_INDEX = 5;

/**
 * The rung the season's clean ending asks for (#322).
 *
 * `plotStore.resolveFinale` used to test `ethics >= 0`, and both halves of that
 * were wrong. It read a raw number nobody is ever shown, so the ending was
 * something you found out about afterwards rather than something you could have
 * played toward — and against the pre-#320 verb table it was **unreachable**:
 * 13 of 14 verbs negative, a career landing near −1,625. Half of Season 1's
 * ending was dead content.
 *
 * It is a rung now, and deliberately one ABOVE the neutral middle. `>= 0` asked
 * only that you had not sunk; the season's clean branch should ask that the
 * scene actually counts you as somebody, which is a thing you do rather than a
 * thing you avoid. A player carrying "Unknown quantity" can read that they are
 * not there yet, and knows what would take them there.
 *
 * Stated here and nowhere else — the store reads this, and the audit and the
 * suite measure reachability against it rather than against a copy.
 */
export const CLEAN_FINALE_RUNG: EthicsRung = 'Reliable';

export const EthicsEngine = {
  ETHICS_DELTA,
  ETHICS_MIN,
  ETHICS_MAX,
  CORPORATE_CREDIT_SCALE,
  CORPORATE_DAMAGE_SCALE,

  /** Whether this employer is one the scene counts as a paymaster. */
  isCorporate(faction: Faction): boolean {
    return CORPORATE_FACTIONS.includes(faction);
  },

  /**
   * What completing this verb for this employer shifts the standing by.
   *
   * The employer never flips a sign — corporate work makes a good act count
   * for less and a bad one for more, never the reverse. Rounded away from zero
   * so a scaled act never silently becomes free.
   */
  deltaFor(type: MissionType, faction: Faction = 'independent'): number {
    const base = ETHICS_DELTA[type] ?? 0;
    if (base === 0 || !this.isCorporate(faction)) return base;
    const scaled = base * (base > 0 ? CORPORATE_CREDIT_SCALE : CORPORATE_DAMAGE_SCALE);
    return base > 0 ? Math.ceil(scaled) : Math.floor(scaled);
  },


  ETHICS_RUNGS,
  NEUTRAL_RUNG_INDEX,
  CLEAN_FINALE_RUNG,

  /**
   * The rung index for a standing. Monotone by construction: the value is
   * mapped across the clamped range in equal bands, so a higher standing can
   * never yield a lower rung.
   */
  rungIndexFor(value: number): number {
    const v = EthicsEngine.clamp(value);
    const span = ETHICS_MAX - ETHICS_MIN;
    const band = Math.floor(((v - ETHICS_MIN) / span) * ETHICS_RUNGS.length);
    return Math.max(0, Math.min(ETHICS_RUNGS.length - 1, band));
  },

  /** What the scene calls you. The only thing any surface may display. */
  rungFor(value: number): EthicsRung {
    return ETHICS_RUNGS[EthicsEngine.rungIndexFor(value)]!;
  },

  /**
   * Has the standing left the rung the scene last remarked on?
   *
   * Compares an ALREADY-ANNOUNCED rung with a live value rather than a before
   * and an after, which is what makes the telegraph reload-proof by
   * construction: the announced rung is persisted, so a save reloaded inside
   * the same rung has nothing to report, and one that somehow slipped a rung
   * while unobserved still gets exactly one message. A jump of several rungs is
   * one event naming where you have landed, not a burst of one per band.
   */
  crossingFrom(announcedRungIndex: number, value: number): RungCrossing | null {
    const last = Math.max(0, Math.min(ETHICS_RUNGS.length - 1, announcedRungIndex));
    const toIndex = EthicsEngine.rungIndexFor(value);
    if (toIndex === last) return null;
    return {
      direction: toIndex > last ? 'up' : 'down',
      from: ETHICS_RUNGS[last]!,
      to: ETHICS_RUNGS[toIndex]!,
      toIndex,
    };
  },

  /** Is the standing at or above this rung? The comparison every gate uses. */
  atLeastRung(value: number, rung: EthicsRung): boolean {
    return EthicsEngine.rungIndexFor(value) >= ETHICS_RUNGS.indexOf(rung);
  },

  /**
   * Does the scene count this standing as clean, for the purpose of the season
   * finale? A rung comparison, so the story judges you by the name you have
   * been carrying rather than by a figure you were never shown.
   */
  isCleanStanding(value: number): boolean {
    return EthicsEngine.atLeastRung(value, CLEAN_FINALE_RUNG);
  },

  /**
   * Apply a shift within the bounds. The clamp lives here AND at the store's
   * single mutation site: a value that can run to −1,600 has no scale to put
   * names on, and an unbounded axis cannot have a reachable top rung.
   */
  clamp(value: number): number {
    return Math.max(ETHICS_MIN, Math.min(ETHICS_MAX, value));
  },
};


