import type { Mission } from '../types/game';
import type { WorldServer } from '../types/network';
import { ArchetypeEngine } from './ArchetypeEngine';

/**
 * The three questions you get to ask before you commit.
 *
 * Uplink's `Mission` carried three authored answers — `whysomuchmoney`,
 * `howsecure`, `whoisthetarget` — askable on the contact screen before
 * accepting. Our negotiation (#153) is good and is entirely about **price**:
 * more money, half up front, all up front. There was no way to ask about
 * **risk**, which is the first question a professional actually asks, and no way
 * to spend standing on *information* instead of on cash.
 *
 * **Standing buys fidelity, not availability.** Every question is always
 * askable and costs nothing but the clock; reputation decides whether the answer
 * comes back straight, hedged or refused. Same rule as the `sensor` and the
 * Trace-Tracker: gate the information, never the effect.
 *
 * Pure: no store, no clock, no `Math.random`. The caller supplies the world.
 */

export type BriefingQuestion = 'why_money' | 'how_secure' | 'who_target';

export const BRIEFING_QUESTIONS: readonly BriefingQuestion[] = [
  'why_money',
  'how_secure',
  'who_target',
] as const;

export const QUESTION_LABEL: Record<BriefingQuestion, string> = {
  why_money: 'WHY SO MUCH MONEY?',
  how_secure: 'HOW SECURE IS IT?',
  who_target: 'WHO IS THE TARGET?',
};

/** How straight an answer came back. */
export type AnswerFidelity = 'refused' | 'hedged' | 'straight';

export interface BriefingAnswer {
  fidelity: AnswerFidelity;
  /** What the contact actually says. Never empty. */
  text: string;
}

/** Reputation at or above which a contact will hedge rather than stonewall. */
export const HEDGE_AT = 6;
/** Reputation at or above which a contact answers straight. */
export const STRAIGHT_AT = 18;
/**
 * Working for the faction that posted the job buys the trust of a few points of
 * reputation — they already consider you one of theirs.
 */
export const ALIGNED_BONUS = 6;

export const BriefingEngine = {
  BRIEFING_QUESTIONS,
  HEDGE_AT,
  STRAIGHT_AT,
  ALIGNED_BONUS,

  /**
   * How much this employer trusts you: reputation, plus a little for being on
   * their side already. Monotone in reputation by construction.
   */
  trustFor(opts: {
    rating: number;
    faction: Mission['faction'];
    playerFaction: Mission['faction'];
  }): number {
    const aligned =
      opts.faction !== 'neutral' &&
      opts.faction !== 'independent' &&
      opts.faction === opts.playerFaction;
    return Math.max(0, opts.rating) + (aligned ? ALIGNED_BONUS : 0);
  },

  /** Refused → hedged → straight, monotone in trust. */
  fidelityFor(trust: number): AnswerFidelity {
    if (trust >= STRAIGHT_AT) return 'straight';
    if (trust >= HEDGE_AT) return 'hedged';
    return 'refused';
  },

  /**
   * Ask one question. Deterministic for a given (mission, question, trust) —
   * there is no roll, so a reload cannot re-roll the answer.
   *
   * `target` is the contract's server when the caller knows it. "How secure"
   * deliberately returns the EMPLOYER'S characterisation rather than a reading:
   * it can be wrong when they are lying or ignorant, which is exactly why "why
   * so much money" exists beside it. Recon tools stay the authority on facts.
   */
  ask(
    mission: Mission,
    question: BriefingQuestion,
    opts: { rating: number; playerFaction: Mission['faction']; target?: WorldServer },
  ): BriefingAnswer {
    const trust = this.trustFor({
      rating: opts.rating,
      faction: mission.faction,
      playerFaction: opts.playerFaction,
    });
    const fidelity = this.fidelityFor(trust);
    return { fidelity, text: this.textFor(mission, question, fidelity, opts.target) };
  },

  /** The words. Split out so the fidelity ladder stays readable above. */
  textFor(
    mission: Mission,
    question: BriefingQuestion,
    fidelity: AnswerFidelity,
    target?: WorldServer,
  ): string {
    if (fidelity === 'refused') return REFUSALS[question];

    switch (question) {
      case 'why_money':
        return this.whyMoney(mission, fidelity);
      case 'how_secure':
        return this.howSecure(mission, fidelity, target);
      case 'who_target':
        return this.whoTarget(mission, fidelity);
    }
  },

  /**
   * Where an employer either admits the catch or talks around it. The catch is
   * derived from what the contract actually is, so it can't contradict the job.
   */
  whyMoney(mission: Mission, fidelity: AnswerFidelity): string {
    const hard = mission.securityLevel >= 4;
    const nasty = NASTY_VERBS.has(mission.type);
    const rich = mission.reward >= 6000;

    if (fidelity === 'hedged') {
      if (nasty) return 'It is a delicate job. We pay for discretion, not for difficulty.';
      if (hard) return 'The target is not a soft one. That is all the detail I am authorised for.';
      return rich
        ? 'The client is in a hurry. People in a hurry pay badly and quickly.'
        : 'It pays what the work is worth. Nothing you need to read into.';
    }
    if (nasty) {
      return 'Because somebody real gets hurt and we would rather it was not one of our own people. That is what you are being paid for — not the hacking.';
    }
    if (hard) {
      return 'Because the box bites. Expect live monitoring and a trace that does not wander. Two of ours have already turned it down.';
    }
    return rich
      ? 'Because the client wants it tonight and has no leverage left. Their budget is our margin and yours.'
      : 'It does not pay much, honestly. It is a straightforward job and priced like one.';
  },

  /**
   * The employer's VIEW of the target's defences — never a scan. Where they are
   * ignorant they understate, which is the whole reason this can mislead you.
   */
  howSecure(mission: Mission, fidelity: AnswerFidelity, target?: WorldServer): string {
    // What they believe, which is the contract's stated level — not the live
    // host, which may have hardened since the job was written.
    const stated = mission.securityLevel;
    const actual = target?.securityLevel ?? stated;
    const understated = actual > stated;

    if (fidelity === 'hedged') {
      return stated >= 4
        ? 'Heavily. I would not send a beginner. Beyond that, our information is old.'
        : 'Lightly, as far as we know. Our information is not fresh — read that how you like.';
    }

    const arche = target ? ArchetypeEngine.profileFor(target).archetype : null;
    const shape = arche ? ` They run it like a ${arche}.` : '';
    const caveat = understated
      ? ' Though I will be straight with you: that is what it was when the job was written. If somebody has been in there since, it will be worse.'
      : '';
    return `${LEVEL_WORD[Math.max(1, Math.min(5, stated)) - 1]}${shape}${caveat}`;
  },

  /**
   * Names the person where the contract resolves to one — the hook into the
   * identity graph, and the difference between deleting a row and ruining a
   * named human being.
   */
  whoTarget(mission: Mission, fidelity: AnswerFidelity): string {
    const person = subjectOf(mission);
    if (!person) {
      return fidelity === 'hedged'
        ? 'Nobody. It is a machine and a document, and there is no name on this one.'
        : 'There is no person on this contract — it is a system and what is on it. Whoever it inconveniences is not our concern or yours.';
    }
    if (fidelity === 'hedged') {
      return 'There is a name on it. I am not giving it to you until you have signed.';
    }
    return `${person.name}. ${person.note} Take that into account or do not — but do not tell me afterwards that you did not ask.`;
  },

  /**
   * The identity this contract is aimed at, when it is aimed at one. Read from
   * the fields the verbs already carry, so the answer can never disagree with
   * the job.
   */
  subjectOf(mission: Mission): { id: string; name: string } | null {
    const p = subjectOf(mission);
    return p ? { id: p.id, name: p.name } : null;
  },
};

/** Verbs where a person, not a company, takes the damage. */
const NASTY_VERBS = new Set<Mission['type']>([
  'frame_user',
  'trace_hacker',
  'plant_evidence',
  'mark_deceased',
]);

const REFUSALS: Record<BriefingQuestion, string> = {
  why_money:
    'You are asking questions above your standing. Take the job or leave it on the board.',
  how_secure:
    'We do not brief operators we have not worked with. Find out the way everyone else did.',
  who_target:
    'That is need-to-know, and at your rating you do not need to know.',
};

const LEVEL_WORD = [
  'Barely at all. Somebody set it up years ago and nobody has looked at it since.',
  'Lightly. A perimeter and a password, both older than they should be.',
  'Properly. Somebody is paid to care about that box.',
  'Heavily. Live monitoring, and they will notice you before you are finished.',
  'As well as anything on the wire. If you have to ask, do not take it.',
];

/** Pull the aimed-at person off whichever field this verb uses. */
function subjectOf(
  mission: Mission,
): { id: string; name: string; note: string } | null {
  if (mission.frameTarget) {
    return {
      id: mission.frameTarget.identityId,
      name: mission.frameTarget.subjectName,
      note: `They have done nothing. The charge we want on them is "${mission.frameTarget.charge}".`,
    };
  }
  if (mission.recordEdit) {
    return {
      id: mission.recordEdit.identityId,
      name: mission.recordEdit.subjectName,
      note: 'Our client wants their paper life adjusted. Whether that helps them or ends them is between you and your conscience.',
    };
  }
  if (mission.traceTarget) {
    return {
      id: mission.traceTarget.receiverId,
      name: mission.traceTarget.receiverName,
      note: `They took money from ${mission.traceTarget.payerName} and somebody wants that provable.`,
    };
  }
  return null;
}
