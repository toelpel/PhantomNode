import { mulberry32, hashString } from './rng';

/**
 * The episodic-story scheduler — Uplink's plotgenerator, ported to a pure,
 * testable core. The story is a self-perpetuating chain of scheduled beats:
 * each scene, when it runs, fires its content (mail / news / mission / world
 * mutation) AND schedules its successor(s) at `now + delay + jitter`. A flat
 * dispatcher (the scene catalog in data/s1plot) routes `(act, scene)`.
 *
 * This module owns only the scheduling math (pure); plotStore holds the queue
 * and fires the content, and the catalog holds the prose. Beats fire exactly
 * once — the store guards on a fired-key set (the music/cheat-mail pattern).
 */

export interface ScheduledBeat {
  act: number;
  scene: number;
  runAtTick: number;
}

export const PlotEngine = {
  /** Stable key for an (act, scene) — used for fire-once + dispatch. */
  key(act: number, scene: number): string {
    return `${act}.${scene}`;
  },

  /**
   * Deterministic jitter (0..spread ticks) so beats land a little apart without
   * `Math.random` — derived from the world seed + the beat id, per house rules.
   */
  jitter(seed: number, act: number, scene: number, spread: number): number {
    if (spread <= 0) return 0;
    const rng = mulberry32(((seed >>> 0) ^ hashString(`${act}.${scene}`)) >>> 0);
    return Math.floor(rng() * spread);
  },

  /** Schedule a beat at `tick + delay + jitter`. */
  schedule(
    act: number,
    scene: number,
    tick: number,
    delay: number,
    spread: number,
    seed: number,
  ): ScheduledBeat {
    return {
      act,
      scene,
      runAtTick: tick + Math.max(0, delay) + this.jitter(seed, act, scene, spread),
    };
  },

  /** Beats whose time has come at `tick`. */
  due(pending: ScheduledBeat[], tick: number): ScheduledBeat[] {
    return pending.filter((b) => tick >= b.runAtTick);
  },
};
