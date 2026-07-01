import type { Backdoor } from '../types/network';

/**
 * Foothold math for the "you were already inside" re-entry path. Pure +
 * engine-side so it's unit-testable and free of store/React coupling.
 *
 * The loop: land a successful breach on a host → you leave a foothold. While it
 * lives, re-connecting skips the front-door bypass (proxies + password) and
 * drops you straight to `access` — you don't re-crack a door you already own.
 *
 * It is deliberately NOT closed by `hardenServer`: hardening raises the FRONT
 * door (proxies/passwordStrength); the foothold is the BACK door and bypasses
 * exactly those. The things that DO end it, in the spirit of the fiction:
 *   1. Time — it goes cold on its own (they rotate creds, reboot, etc.).
 *   2. Detection — the moment your access logs are NOTICED (LogEngine), they
 *      find and pull the implant. This is the meaningful coupling: scrub your
 *      logs and the door stays open; leave them and you lose it (plus heat).
 *   3. GHOST_7 — a hostile nemesis burns your footholds on a counter-hack.
 *
 * Skipping the bypass phases is its own reward: you never touch the hottest
 * mid-breach trace phases, so re-runs are faster AND cooler. No extra trace
 * discount is applied on top — the skipped time IS the discount.
 */
export const BackdoorEngine = {
  /** Ticks a fresh foothold stays warm before it goes cold on its own. Sits in
   *  the same ballpark as LogEngine.BASE_NOTICE_TICKS so the race is real: if
   *  you never scrub, the host tends to notice you around the time the door
   *  would have timed out anyway. */
  PERSIST_TICKS: 500,

  /** Plant (or refresh) a foothold as of `currentTick`. */
  plant(currentTick: number): Backdoor {
    return {
      plantedTick: currentTick,
      expiresTick: currentTick + this.PERSIST_TICKS,
    };
  },

  /** Is this foothold still usable right now? */
  isLive(backdoor: Backdoor | undefined, currentTick: number): boolean {
    return backdoor !== undefined && currentTick < backdoor.expiresTick;
  },

  /** Ticks left before it goes cold (0 once expired / absent). */
  remainingTicks(backdoor: Backdoor | undefined, currentTick: number): number {
    if (!backdoor) return 0;
    return Math.max(0, backdoor.expiresTick - currentTick);
  },
};
