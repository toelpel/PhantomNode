import type { MasteryCategory } from '../types/player';

/**
 * Skipping a minigame has exactly ONE path now:
 *
 *   OUTCLASS — your relevant software version is well beyond the target's
 *   security tier ("this target is below your capability floor"). Zero penalty.
 *   Respects the player's time on trivially outclassed boxes.
 *
 * The old "MASTERY" path let you skip a minigame *because you got good at it* —
 * a design that argued its own minigames were chores. That's gone. Mastery now
 * makes you better *at playing* the minigame (see sweetSpotBonus) instead of
 * letting you not play it. You earn it by hand-playing; it buys a bigger margin,
 * never a skip.
 *
 * Security 5 (mil-grade) NEVER auto-resolves. Those moments stay hand-played.
 */

/**
 * Mastery milestones — crossing one widens your timing margin a little more and
 * fires a "muscle memory" toast. Not tied to autopilot anymore.
 */
const MASTERY_MILESTONES = [25, 50, 75, 95] as const;

const HARD_SECURITY_CAP = 4;
const OUTCLASS_DELTA = 2;
const OUTCLASS_TRACE_PENALTY = 0;
const MASTERY_CAP = 100;
const MAX_SWEET_BONUS = 14; // px of extra sweet-spot width at full mastery

export type AutoMode = 'outclass';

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
    /** Kept for call-site compatibility; no longer gates autopilot. */
    mastery?: number;
    targetSecurity: number;
    softwareVersion?: number;
  }): AutoEligibility {
    const { targetSecurity, softwareVersion } = opts;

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

    // No mastery-skip anymore — the only way to skip is to outclass the target.
    const need = targetSecurity + OUTCLASS_DELTA;
    return {
      mode: null,
      label: 'AUTOPILOT',
      reason: `LOCKED · sec-${targetSecurity}`,
      tracePenalty: 0,
      unlockHint: `hand-fly this — or outclass it with software v${need}+ (you have v${softwareVersion ?? 1})`,
    };
  }

  /**
   * Extra sweet-spot width (px) earned through mastery. Mastery makes the
   * minigame more forgiving *to play* — it never removes it. 0 at zero mastery,
   * up to MAX_SWEET_BONUS at full.
   */
  static sweetSpotBonus(mastery: number): number {
    const m = Math.max(0, Math.min(MASTERY_CAP, mastery));
    return Math.round((m / MASTERY_CAP) * MAX_SWEET_BONUS);
  }

  /**
   * How many extra ProxyBreaker cipher positions your muscle memory pre-decodes
   * (0 below 75 mastery, 1 at/above). Like sweetSpotBonus: mastery makes the
   * puzzle easier to solve, never skipped. The layer always leaves ≥2 to decode.
   */
  static proxyPreSolveBonus(mastery: number): number {
    return mastery >= 75 ? 1 : 0;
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
   * Returns the new mastery value (clamped) plus the milestone thresholds newly
   * crossed by this update. Used by the playerStore action to fire "muscle
   * memory improved" toasts.
   */
  static applyGain(prev: number, gain: number): {
    next: number;
    crossed: number[];
  } {
    const next = Math.min(MASTERY_CAP, prev + gain);
    const crossed = MASTERY_MILESTONES.filter((m) => prev < m && next >= m);
    return { next, crossed: [...crossed] };
  }

  static get MAX_MASTERY(): number {
    return MASTERY_CAP;
  }
}
