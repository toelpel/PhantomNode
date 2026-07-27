import type { Mission } from '../types/game';
import { mulberry32, hashString } from './rng';

/**
 * The contract that gets posted about YOU.
 *
 * Uplink's `ConsequenceGenerator::ComputerHacked` did something we never did:
 * when a company noticed a break-in it **generated a trace-hacker contract on
 * the open market**, and NPC agents took it (`Agent::AttemptMission_TraceUser`).
 * That closed the loop symmetrically — every job on your board was somebody
 * else's accident, and your accident went onto somebody else's board.
 *
 * We had every part and no closure: `MissionType 'trace_hacker'` exists as a verb
 * the *player* performs, `TracerEngine` walks a saved route, `AgentEngine` gives
 * operators handles, `RivalEngine` races a named rival with a live ETA — and
 * nothing ever aimed any of it at the player. A noticed footprint produced heat,
 * hardening and a trace preload: invisible bookkeeping.
 *
 * This engine derives the contract. It is pure: no store, no `Math.random`, no
 * clock of its own. Uplink also explicitly guarded against re-posting while a
 * machine was already under investigation — without that guard a noisy night
 * spawns a dogpile — so `idFor` is deterministic per footprint and the caller
 * dedupes on it.
 *
 * This AUGMENTS the existing high-heat pursuer rather than replacing it: that
 * stays the elite FSB layer that spawns silently, this is the ordinary
 * contract-market layer in front of it, with a window to act in.
 */

export interface BountyTerms {
  /** What the employer is paying to have you found. */
  reward: number;
  /** Ticks from posting until an operator accepts it. */
  pickupDelay: number;
  /** Credits to make it go away before anyone takes it. */
  buyoutCost: number;
}

/** Reward band. A bank wants you found rather more than a university does. */
const REWARD_MIN = 1200;
const REWARD_MAX = 14000;
/** Pickup window. A serious job is grabbed faster — less time to react. */
const PICKUP_MIN = 90;
const PICKUP_MAX = 420;
/** Buying a contract off the board costs more than it pays — you're an outbidder. */
export const BUYOUT_MARKUP = 1.6;
/** Paying off a hunter is not what the underground respects. */
export const BUYOUT_ETHICS = -12;
/** Standing gained for shaking the hunter the hard way. */
export const SURVIVED_RATING = 3;

export const BountyEngine = {
  BUYOUT_MARKUP,
  BUYOUT_ETHICS,
  SURVIVED_RATING,

  /**
   * Stable id for the bounty resting on one footprint. The caller dedupes on
   * this, which is what keeps a noisy night from posting five contracts about
   * the same log entry.
   */
  idFor(logId: string): string {
    return `bounty-${logId}`;
  },

  /**
   * Terms from the intrusion's severity (0..1) and the host's security level.
   * Monotone in both: a worse footprint on a harder host pays more and is taken
   * sooner. Deterministic — the jitter is seeded off the footprint id so the same
   * evidence always produces the same contract.
   */
  termsFor(opts: {
    severity: number;
    securityLevel: number;
    logId: string;
  }): BountyTerms {
    const sev = clamp(opts.severity, 0, 1);
    const sec = clamp(opts.securityLevel, 1, 5);
    // Severity dominates; the host's own security adds weight because a hard
    // target has more to lose and a bigger budget.
    const weight = clamp(sev * 0.7 + ((sec - 1) / 4) * 0.3, 0, 1);
    const rng = mulberry32(hashString(`bounty:${opts.logId}`));
    const jitter = 0.9 + rng() * 0.2;

    const reward = Math.round(
      (REWARD_MIN + (REWARD_MAX - REWARD_MIN) * weight) * jitter,
    );
    // Inverted: heavier weight → shorter fuse.
    const pickupDelay = Math.round(
      PICKUP_MAX - (PICKUP_MAX - PICKUP_MIN) * weight,
    );
    return {
      reward,
      pickupDelay,
      buyoutCost: Math.round(reward * BUYOUT_MARKUP),
    };
  },

  /** Ticks until an operator takes it, or 0 once the window has closed. */
  ticksToPickup(mission: Mission, currentTick: number): number {
    const at = mission.bounty?.pickupAtTick;
    if (at === undefined) return 0;
    return Math.max(0, at - currentTick);
  },

  /** Has the window closed? (Independent of whether pickup has been processed.) */
  isDue(mission: Mission, currentTick: number): boolean {
    const at = mission.bounty?.pickupAtTick;
    return at !== undefined && currentTick >= at;
  },

  /** A bounty nobody has accepted yet — the only state the player can act on cheaply. */
  isOpen(mission: Mission): boolean {
    return !!mission.bounty && !mission.bounty.takenBy && !mission.completed && !mission.failed;
  },

  /** Is this listing about the player? Never acceptable, wherever it appears. */
  isAboutPlayer(mission: Mission): boolean {
    return !!mission.bounty;
  },

  /**
   * Build the contract. The target is your own gateway — that is the honest
   * `targetServerId` for a job whose objective is you — and the verb is
   * `trace_hacker`, the same one the player performs when hunting somebody else.
   */
  build(opts: {
    logId: string;
    reportedById: string;
    reportedByName: string;
    employer: string;
    severity: number;
    securityLevel: number;
    currentTick: number;
  }): Mission {
    const terms = this.termsFor({
      severity: opts.severity,
      securityLevel: opts.securityLevel,
      logId: opts.logId,
    });
    return {
      id: this.idFor(opts.logId),
      title: `TRACE INTRUDER — ${opts.reportedByName}`,
      employer: opts.employer,
      description:
        `${opts.reportedByName} has flagged an unauthorised access on its systems and is paying to have the ` +
        `operator behind it identified. The log they are working from is yours. Scrub it before somebody ` +
        `takes this job, point it at somebody else, or buy the contract off the board — otherwise expect ` +
        `company.`,
      targetServerId: 'gateway',
      type: 'trace_hacker',
      reward: terms.reward,
      reputationGain: 0,
      securityLevel: clamp(opts.securityLevel, 1, 5) as Mission['securityLevel'],
      deadline: null,
      completed: false,
      failed: false,
      accepted: false,
      faction: 'neutral',
      bounty: {
        reportedById: opts.reportedById,
        evidenceLogId: opts.logId,
        pickupAtTick: opts.currentTick + terms.pickupDelay,
        postedAtTick: opts.currentTick,
        severity: clamp(opts.severity, 0, 1),
        buyoutCost: terms.buyoutCost,
      },
    };
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
