import { ArchetypeEngine, type ArchetypeInput } from './ArchetypeEngine';

/**
 * The Adaptive Sentinel — an in-session, per-target AI that reads *how* the
 * player breaks in and adapts in real time. It is the counterpart axis to
 * GHOST_7 (nemesisStore): she tracks which bounce hops you reuse *across* jobs;
 * the Sentinel tracks how you behave *inside one* job. Neither duplicates the
 * other.
 *
 * This module is pure (no React, no store access) so the whole adaptive model
 * is testable with hand-built fixtures — mirrors LanEngine / TraceEngine. It
 * *decides* what the sentinel knows and what it wants to do; it does NOT apply
 * effects. Effect application (trace surge, re-cipher, lock harden, tool jam)
 * lives at the call sites the engine can't reach into.
 */

/** A "tell" the player emits that feeds the sentinel's read. */
export type SentinelTell = 'dwell' | 'fumble' | 'repeat' | 'noisy';

/** What the sentinel does when its read maxes out. */
export type Countermeasure = 'trace_surge' | 're_cipher' | 'lock_harden' | 'tool_jam';

export interface SentinelState {
  /** The read on the player, 0..100. Shown as the SENTINEL bar. */
  confidence: number;
  /** How many of each tell the player has emitted this session. */
  tells: Record<SentinelTell, number>;
  /** A countermeasure has been chosen and telegraphed, awaiting fire. */
  armed: Countermeasure | null;
  /** Tick at which `armed` was set — fire is allowed TELEGRAPH_TICKS later. */
  telegraphedAtTick: number | null;
  /** No new arming until this tick — the build→fire→recover rhythm. */
  cooldownUntilTick: number;
  /** Phished maintainer → the sentinel boots half-blind (see `initial`). */
  blindSpot: boolean;
  /** Whether the blind spot's one free arm-suppression has been spent. */
  firstArmSuppressed: boolean;
  /** Tick until which a fired trace-surge is active (store-applied effect). */
  surgeUntilTick: number;
  /** Bumped by the store each time RE-CIPHER fires — ProxyBreaker watches it. */
  reCipherNonce: number;
  /** Bumped by the store each time LOCK HARDEN fires — LanView watches it. */
  lockHardenNonce: number;
  /** AI-Disrupter can't be redeployed until this tick (panic button, not off-switch). */
  disruptCooldownUntil: number;
  /** Set once the session's first countermeasure has posted a news headline. */
  newsPosted: boolean;
}

/**
 * Legacy floor — kept for reference/back-compat. Sentinel presence is now
 * decided by the target's archetype (ArchetypeEngine), not this threshold, so
 * a Maze at sec 5 can lack a sentinel while an Adaptive at sec 1 has one.
 */
export const SENTINEL_MIN_SECURITY = 4;

/** Per-tell confidence gain. Fumbling and repeating read louder than dwelling. */
export const TELL_WEIGHT: Record<SentinelTell, number> = {
  dwell: 3,
  fumble: 10,
  repeat: 8,
  noisy: 6,
};

/** Baseline suspicion a fresh sentinel starts at; a blind spot starts at 0. */
export const BASE_CONFIDENCE = 12;
/** Confidence at which the sentinel arms a countermeasure. */
export const ARM_THRESHOLD = 100;
/** Ticks between arming (telegraph) and the countermeasure landing. */
export const TELEGRAPH_TICKS = 1;
/** Ticks the sentinel cools down after firing before it can re-arm. */
export const COOLDOWN_TICKS = 25;
/** Confidence the sentinel resets to after firing (or a suppressed arm). */
export const POST_FIRE_CONFIDENCE = 25;

/** Trace-speed multiplier while a fired trace-surge is live. */
export const SURGE_MULT = 2;
/** How long a fired trace-surge lasts. */
export const SURGE_TICKS = 12;

/** AI-Disrupter confidence drop: base + per extra tool version. */
export const DISRUPT_BASE = 45;
export const DISRUPT_PER_VERSION = 25;
/** Ticks before AI-Disrupter can be redeployed against the same sentinel. */
export const DISRUPT_COOLDOWN_TICKS = 30;

const ZERO_TELLS: Record<SentinelTell, number> = {
  dwell: 0,
  fumble: 0,
  repeat: 0,
  noisy: 0,
};

/** Which countermeasure a given dominant tell prefers. */
const TELL_MEASURE: Record<SentinelTell, Countermeasure> = {
  dwell: 'trace_surge',
  fumble: 're_cipher',
  repeat: 'lock_harden',
  noisy: 'tool_jam',
};

/**
 * Tiebreak priority when two tells are level — behavioural tells take
 * precedence over passive dwell, so an active player's dominant *choice* drives
 * the sentinel's response.
 */
const TELL_PRIORITY: SentinelTell[] = ['fumble', 'repeat', 'noisy', 'dwell'];

export class SentinelEngine {
  /**
   * Does this target field a sentinel? Decided by its archetype, not its raw
   * security level — Fortress and Adaptive defend with one; Maze/Watched/Legacy
   * don't. Mirrors LanEngine.hasLan.
   */
  static hasSentinel(server: ArchetypeInput): boolean {
    return ArchetypeEngine.profileFor(server).hasSentinel;
  }

  /**
   * A fresh sentinel. `startBias` (from the archetype profile) is added to the
   * baseline suspicion, so an Adaptive target boots hotter than a Fortress. A
   * blind-spot (phished maintainer) always starts at 0 regardless of bias.
   */
  static initial(opts: { blindSpot?: boolean; startBias?: number } = {}): SentinelState {
    const blindSpot = !!opts.blindSpot;
    const base = Math.max(
      0,
      Math.min(ARM_THRESHOLD, BASE_CONFIDENCE + (opts.startBias ?? 0)),
    );
    return {
      confidence: blindSpot ? 0 : base,
      tells: { ...ZERO_TELLS },
      armed: null,
      telegraphedAtTick: null,
      cooldownUntilTick: 0,
      blindSpot,
      firstArmSuppressed: false,
      surgeUntilTick: 0,
      reCipherNonce: 0,
      lockHardenNonce: 0,
      disruptCooldownUntil: 0,
      newsPosted: false,
    };
  }

  /** The tell the player has emitted most, resolving ties by priority. */
  static dominantTell(tells: Record<SentinelTell, number>): SentinelTell {
    let best: SentinelTell = 'dwell';
    let bestCount = -1;
    for (const t of TELL_PRIORITY) {
      const c = tells[t];
      if (c > bestCount) {
        best = t;
        bestCount = c;
      }
    }
    return best;
  }

  /** The countermeasure the sentinel would arm given its current tell profile. */
  static chooseCountermeasure(tells: Record<SentinelTell, number>): Countermeasure {
    return TELL_MEASURE[this.dominantTell(tells)];
  }

  /**
   * Record a tell. Climbs confidence by the tell's weight (capped), and once
   * the arming threshold is crossed — and the sentinel is off cooldown and not
   * already armed — arms the countermeasure that matches the dominant tell,
   * stamping the telegraph tick. A blind-spot sentinel eats its first arm.
   */
  static observe(
    state: SentinelState,
    tell: SentinelTell,
    tick: number,
  ): SentinelState {
    const tells = { ...state.tells, [tell]: state.tells[tell] + 1 };
    const confidence = Math.min(ARM_THRESHOLD, state.confidence + TELL_WEIGHT[tell]);
    const next: SentinelState = { ...state, tells, confidence };

    const canArm =
      confidence >= ARM_THRESHOLD &&
      state.armed === null &&
      tick >= state.cooldownUntilTick;
    if (!canArm) return next;

    if (state.blindSpot && !state.firstArmSuppressed) {
      // The phished blind spot swallows the first countermeasure whole.
      return {
        ...next,
        firstArmSuppressed: true,
        confidence: POST_FIRE_CONFIDENCE,
        cooldownUntilTick: tick + COOLDOWN_TICKS,
      };
    }
    return {
      ...next,
      armed: this.chooseCountermeasure(tells),
      telegraphedAtTick: tick,
    };
  }

  /** Has an armed countermeasure finished its telegraph and become live? */
  static readyToFire(state: SentinelState, tick: number): boolean {
    return (
      state.armed !== null &&
      state.telegraphedAtTick !== null &&
      tick >= state.telegraphedAtTick + TELEGRAPH_TICKS
    );
  }

  /**
   * Pop the armed countermeasure. Returns the measure to apply (at the call
   * site) plus the post-fire state — confidence bled off, cooldown started.
   * Caller must guard with `readyToFire`.
   */
  static fire(
    state: SentinelState,
    tick: number,
  ): { state: SentinelState; measure: Countermeasure } {
    const measure = state.armed ?? 'trace_surge';
    return {
      measure,
      state: {
        ...state,
        armed: null,
        telegraphedAtTick: null,
        confidence: POST_FIRE_CONFIDENCE,
        cooldownUntilTick: tick + COOLDOWN_TICKS,
      },
    };
  }

  /** Is AI-Disrupter off cooldown and deployable against this sentinel? */
  static canDisrupt(state: SentinelState, tick: number): boolean {
    return tick >= state.disruptCooldownUntil;
  }

  /**
   * AI-Disrupter counterplay: blind the sentinel. Drops confidence (more for a
   * higher tool version), disarms any pending countermeasure, and starts the
   * redeploy cooldown. Caller should guard with `canDisrupt`.
   */
  static disrupt(
    state: SentinelState,
    toolVersion: number,
    tick: number,
  ): SentinelState {
    const drop = DISRUPT_BASE + Math.max(0, toolVersion - 1) * DISRUPT_PER_VERSION;
    return {
      ...state,
      confidence: Math.max(0, state.confidence - drop),
      armed: null,
      telegraphedAtTick: null,
      disruptCooldownUntil: tick + DISRUPT_COOLDOWN_TICKS,
    };
  }
}
