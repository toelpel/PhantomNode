import type { MissionType } from '../types/game';

/**
 * The headstone.
 *
 * Uplink shipped `GameObituary` for one stated reason — it existed "so the player
 * can keep tabs on his old characters" — and it counted three things we don't
 * count at all: `score_peoplefucked`, `score_systemsfucked`,
 * `score_highsecurityhacks`, alongside the cause of death.
 *
 * Our game over shows six stats and then the only button wipes the run. So a
 * seizure is pure subtraction, and the reroll — the thing Season 1's fiction is
 * *about*, inheriting a dead man's gateway — has no dead men in it.
 *
 * Note the deliberate inversion of the Intel rule (`IntelEngine` re-derives a
 * dossier from the identity graph so an edited record reads back edited): an
 * obituary is a **snapshot**. A dead identity's state no longer exists to
 * re-derive from, so the headstone stores its numbers. `evaluate` is pure, so it
 * is testable without staging a seizure.
 */

export interface Obituary {
  /** Save-slot / agent name at the time of death. */
  handle: string;
  /** Wall-clock ms, stamped by the caller — engines never read the clock. */
  diedAt: number;
  /** In-game tick and the day count derived from it. */
  tick: number;
  dayCount: number;
  /** What ended it, in words. */
  cause: string;
  /** The operator who closed it, when a named hunter did. */
  closedBy?: string;
  credits: number;
  rating: number;
  /** Hidden ethics axis at death — what the underground thought of them. */
  ethics: number;
  totalHacks: number;
  totalTraceEscapes: number;
  /** Uplink's three: what this life actually did to the world. */
  peopleBurned: number;
  systemsDestroyed: number;
  highSecBreaches: number;
  /** Honesty mark carried from the save. Shown, never used to withhold. */
  mark?: 'assisted' | 'compromised';
}

/**
 * Verbs that burn a PERSON. Uplink's signed table is the reference: framing
 * (−20), tracing another operator (−30) and destroying a user (−60) were the
 * underground's cardinal sins, while property damage against a corporation was
 * admired. These are our equivalents.
 *
 * Exhaustive over `MissionType` on purpose — adding a verb without deciding
 * whether it burns somebody is exactly the omission this map exists to prevent.
 */
export const BURNS_A_PERSON: Record<MissionType, boolean> = {
  frame_user: true,
  trace_hacker: true,
  plant_evidence: true,
  mark_deceased: true,
  trace_transfer: true,
  delete_record: false,
  clear_record: false,
  boost_transcript: false,
  resurrect: false,
  steal_file: false,
  bank_transfer: false,
  sabotage: false,
  phish: false,
  lan_infil: false,
};

/** Verbs that destroy a SYSTEM rather than rob it. */
export const DESTROYS_A_SYSTEM: Record<MissionType, boolean> = {
  sabotage: true,
  frame_user: false,
  trace_hacker: false,
  plant_evidence: false,
  mark_deceased: false,
  trace_transfer: false,
  delete_record: false,
  clear_record: false,
  boost_transcript: false,
  resurrect: false,
  steal_file: false,
  bank_transfer: false,
  phish: false,
  lan_infil: false,
};

/** A breach at or above this security level counts as a hard target. */
export const HIGH_SECURITY_AT = 4;

/** In-game minutes per day — the same maths the game-over screen uses. */
const MINUTES_PER_DAY = 60 * 24;

/** How many headstones the graveyard keeps before the oldest fall off. */
export const GRAVEYARD_CAP = 40;

export const ObituaryEngine = {
  HIGH_SECURITY_AT,
  GRAVEYARD_CAP,

  burnsAPerson(type: MissionType): boolean {
    return BURNS_A_PERSON[type] ?? false;
  },

  destroysASystem(type: MissionType): boolean {
    return DESTROYS_A_SYSTEM[type] ?? false;
  },

  isHighSecurity(securityLevel: number): boolean {
    return securityLevel >= HIGH_SECURITY_AT;
  },

  dayCountFor(tick: number): number {
    return Math.max(1, Math.floor(tick / MINUTES_PER_DAY));
  },

  /**
   * Build the record. Pure: everything it needs is passed in, including the
   * wall-clock stamp — engines in this project never read the clock, so the
   * caller supplies it and the result stays reproducible in a test.
   */
  evaluate(input: {
    handle: string;
    diedAt: number;
    tick: number;
    cause: string;
    closedBy?: string;
    credits: number;
    rating: number;
    ethics: number;
    totalHacks: number;
    totalTraceEscapes: number;
    peopleBurned: number;
    systemsDestroyed: number;
    highSecBreaches: number;
    mark?: 'assisted' | 'compromised';
  }): Obituary {
    return {
      handle: input.handle || 'UNNAMED',
      diedAt: input.diedAt,
      tick: Math.max(0, Math.floor(input.tick)),
      dayCount: this.dayCountFor(input.tick),
      cause: input.cause || 'Gateway seized',
      closedBy: input.closedBy,
      credits: Math.round(input.credits),
      rating: Math.round(input.rating),
      ethics: Math.round(input.ethics),
      totalHacks: Math.max(0, input.totalHacks),
      totalTraceEscapes: Math.max(0, input.totalTraceEscapes),
      peopleBurned: Math.max(0, input.peopleBurned),
      systemsDestroyed: Math.max(0, input.systemsDestroyed),
      highSecBreaches: Math.max(0, input.highSecBreaches),
      mark: input.mark,
    };
  },

  /**
   * Add a headstone, newest first, pruning the oldest past the cap so a
   * long-lived install can't grow the store without bound.
   */
  add(graveyard: readonly Obituary[], next: Obituary): Obituary[] {
    return [next, ...graveyard].slice(0, GRAVEYARD_CAP);
  },

  /**
   * One-line summary of what a life did, for a roster row. Reads as a sentence
   * rather than a stat block, because the point of the graveyard is that two runs
   * with the same rating were different lives.
   */
  epitaph(o: Obituary): string {
    const bits: string[] = [];
    if (o.highSecBreaches > 0) {
      bits.push(`${o.highSecBreaches} hard target${o.highSecBreaches === 1 ? '' : 's'}`);
    }
    if (o.systemsDestroyed > 0) {
      bits.push(`${o.systemsDestroyed} system${o.systemsDestroyed === 1 ? '' : 's'} destroyed`);
    }
    if (o.peopleBurned > 0) {
      bits.push(`${o.peopleBurned} ${o.peopleBurned === 1 ? 'person' : 'people'} burned`);
    }
    if (bits.length === 0) return 'Left the wire much as they found it.';
    return bits.join(' · ');
  },
};
