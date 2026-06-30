import type { MasteryCategory } from '../types/player';

/**
 * Mastery-based AUTOPILOT system. Two paths to skipping a minigame:
 *
 *   1. OUTCLASS — your relevant software version is well beyond the target's
 *      security tier. Diegetic: "this target is below your capability floor."
 *      Zero penalty. Only applies to minigames that have a paired tool.
 *
 *   2. MASTERY — you've completed enough of this minigame at this difficulty
 *      to qualify for muscle-memory bypass. +5% trace penalty per use.
 *      Earned by hand-playing the minigame, not by autopiloting it.
 *
 * Security 5 (mil-grade) NEVER auto-resolves. Those moments stay hand-played.
 */

const MASTERY_UNLOCK = [
  { minMastery: 25, maxSec: 1 },
  { minMastery: 50, maxSec: 2 },
  { minMastery: 75, maxSec: 3 },
  { minMastery: 95, maxSec: 4 },
] as const;

const HARD_SECURITY_CAP = 4;
const OUTCLASS_DELTA = 2;
const MASTERY_TRACE_PENALTY = 5;
const OUTCLASS_TRACE_PENALTY = 0;
const MASTERY_CAP = 100;

export type AutoMode = 'mastery' | 'outclass';

export interface AutoEligibility {
  mode: AutoMode | null;
  /** Short label for the button face. */
  label: string;
  /** One-line subtitle / tooltip. */
  reason: string;
  /** Trace % added when AUTOPILOT is engaged. */
  tracePenalty: number;
  /** If null mode, this hints what's still needed. */
  unlockHint?: string;
}

export class MasteryEngine {
  static canAutopilot(opts: {
    category: MasteryCategory;
    mastery: number;
    targetSecurity: number;
    softwareVersion?: number;
  }): AutoEligibility {
    const { mastery, targetSecurity, softwareVersion } = opts;

    if (targetSecurity > HARD_SECURITY_CAP) {
      return {
        mode: null,
        label: 'AUTOPILOT',
        reason: 'mil-grade target — hand-fly only',
        tracePenalty: 0,
        unlockHint: 'sec-5 nodes never autopilot',
      };
    }

    if (
      softwareVersion !== undefined &&
      softwareVersion >= targetSecurity + OUTCLASS_DELTA
    ) {
      return {
        mode: 'outclass',
        label: 'OUTCLASS',
        reason: `software v${softwareVersion} ≫ sec-${targetSecurity} · zero trace cost`,
        tracePenalty: OUTCLASS_TRACE_PENALTY,
      };
    }

    const unlock = [...MASTERY_UNLOCK]
      .reverse()
      .find((t) => mastery >= t.minMastery);
    if (unlock && targetSecurity <= unlock.maxSec) {
      return {
        mode: 'mastery',
        label: 'AUTOPILOT',
        reason: `mastery ${Math.round(mastery)}/100 · +${MASTERY_TRACE_PENALTY}% trace`,
        tracePenalty: MASTERY_TRACE_PENALTY,
      };
    }

    const nextTier = MASTERY_UNLOCK.find((t) => t.maxSec >= targetSecurity);
    if (nextTier) {
      const remaining = nextTier.minMastery - Math.floor(mastery);
      return {
        mode: null,
        label: 'AUTOPILOT',
        reason: `LOCKED · sec-${targetSecurity}`,
        tracePenalty: 0,
        unlockHint: `mastery ${Math.floor(mastery)}/${nextTier.minMastery} — ${remaining} pts to unlock`,
      };
    }

    return {
      mode: null,
      label: 'AUTOPILOT',
      reason: 'LOCKED',
      tracePenalty: 0,
      unlockHint: 'play more sessions to build mastery',
    };
  }

  /**
   * Points to award when the player hand-plays a minigame to completion.
   * Scales with target security so high-sec hacks reward more progress.
   * Perfect runs (no errors / no trace bumps) double the award.
   */
  static gainForCompletion(
    targetSecurity: number,
    perfect: boolean,
  ): number {
    const base =
      targetSecurity <= 1
        ? 2
        : targetSecurity === 2
          ? 3
          : targetSecurity === 3
            ? 5
            : targetSecurity === 4
              ? 7
              : 10;
    return perfect ? base * 2 : base;
  }

  /**
   * Returns the new mastery value (clamped) plus the thresholds that were
   * newly crossed by this update. Used by the playerStore action to fire
   * unlock toasts.
   */
  static applyGain(prev: number, gain: number): {
    next: number;
    crossed: number[];
  } {
    const next = Math.min(MASTERY_CAP, prev + gain);
    const crossed = MASTERY_UNLOCK.filter(
      (t) => prev < t.minMastery && next >= t.minMastery,
    ).map((t) => t.maxSec);
    return { next, crossed };
  }

  static get MAX_MASTERY(): number {
    return MASTERY_CAP;
  }

  static get UNLOCK_TIERS(): ReadonlyArray<{ minMastery: number; maxSec: number }> {
    return MASTERY_UNLOCK;
  }
}
