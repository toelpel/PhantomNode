/**
 * A rotating in-connection monitor (Uplink's system monitor). It sweeps the
 * services a hacked host exposes, one at a time on a fixed cadence, pausing to
 * "dwell" on each briefly. Perform a noisy action on a service while it's under
 * the dwell and the monitor notices — a trace spike. The rhythm the player
 * learns: watch the beam, wait for it to rotate off the service you want, act,
 * move on before it comes back (bypass → act → re-hide).
 *
 * DELIBERATELY DUMB. This is fixed rotation, not adaptation — it is orthogonal
 * to the Adaptive Sentinel (SentinelEngine), which reads *how* you work and
 * escalates. The monitor knows nothing about you; it just sweeps. Nothing here
 * imports or reads sentinel confidence, and that independence is load-bearing:
 * a target can carry both, and they must never feed each other.
 *
 * Pure and stateless, like TraceEngine / components/os/layout: the whole sweep
 * is a function of elapsed ticks and the service count, so nothing is stored on
 * the session (save the seed, not the output). It survives reload for free and
 * cannot desync from the clock.
 */

// 1 tick = 1 in-game minute = 0.5s real (CLAUDE §7). A full sweep is ~30s and
// each service dwells ~4s, so the beam spends most of its slot dark — the gap
// you act in. In ticks: 60-tick sweep, 8-tick dwell.
const SWEEP_TICKS = 60;
const DWELL_TICKS = 8;

/** Trace spike when a noisy action lands on the service under an active dwell. */
export const MONITOR_CATCH_TRACE = 10;

export interface MonitorView {
  /** Which service (index into the host's service list) holds the beam now. */
  index: number;
  /** True during the active dwell window — acting on `index` now is caught. */
  dwelling: boolean;
  /** Ticks until the beam shifts to the next service. */
  ticksUntilShift: number;
}

export class MonitorEngine {
  /**
   * Ticks each service holds the beam, given N services. A bigger host (more
   * services) means a faster sweep per service — but never so fast the slot
   * can't hold a dwell plus a gap. Floored at 2 so there is always a safe tick.
   */
  static slotTicks(serviceCount: number): number {
    const n = Math.max(1, Math.floor(serviceCount));
    return Math.max(2, Math.round(SWEEP_TICKS / n));
  }

  /**
   * How long the beam actively dwells within a slot. Capped one tick below the
   * slot so there is always a gap to act in — the "re-hide" window that makes
   * the rhythm playable rather than a coin flip. Shrinks with N as slots do.
   */
  static dwellTicks(serviceCount: number): number {
    const slot = MonitorEngine.slotTicks(serviceCount);
    return Math.max(1, Math.min(DWELL_TICKS, slot - 1));
  }

  /** The beam's state at a given elapsed tick. */
  static viewAt(elapsedTicks: number, serviceCount: number): MonitorView {
    const n = Math.max(1, Math.floor(serviceCount));
    const slot = MonitorEngine.slotTicks(n);
    const dwell = MonitorEngine.dwellTicks(n);
    const t = Math.max(0, Math.floor(elapsedTicks));
    const index = Math.floor(t / slot) % n;
    const pos = t % slot;
    return { index, dwelling: pos < dwell, ticksUntilShift: slot - pos };
  }

  /**
   * True iff `serviceIndex` is the one under an active dwell right now — i.e.
   * performing a noisy action on it this tick gets you caught.
   */
  static catches(
    elapsedTicks: number,
    serviceIndex: number,
    serviceCount: number,
  ): boolean {
    const v = MonitorEngine.viewAt(elapsedTicks, serviceCount);
    return v.dwelling && v.index === serviceIndex;
  }
}
