import type { LogEntry, SecurityLevel } from '../types/network';

/**
 * Deferred-consequence math for the access-log system. Kept pure + engine-side
 * so it's unit-testable and free of store/React coupling.
 *
 * The loop: breach a host and bail without scrubbing → you leave a `player`
 * log. It sits unnoticed for a while (harder targets notice sooner, messier
 * intrusions notice sooner). Once NOTICED it raises persistent heat and the
 * host goes on alert — every future breach of it starts with preloaded trace
 * until you reconnect and scrub the log. Scrub before the notice fires and
 * there's no consequence at all.
 */
export const LogEngine = {
  /** Baseline ticks before a pristine, benign footprint is noticed. */
  BASE_NOTICE_TICKS: 500,
  /** Hard floor so even a catastrophic breach gives a scrub window. */
  MIN_NOTICE_TICKS: 90,
  /** Cap on total preloaded trace from a host's noticed logs. */
  MAX_PRELOAD: 40,

  /**
   * How incriminating a footprint is (0..1). Getting a root shell is far worse
   * than a bounced connection attempt, and high-value hosts watch their logs
   * more closely, so the same act reads as more severe on them.
   */
  severityFor(opts: {
    accessGranted: boolean;
    securityLevel: SecurityLevel;
  }): number {
    const base = opts.accessGranted ? 0.55 : 0.25;
    const sec = (opts.securityLevel - 1) * 0.08;
    return clamp(base + sec, 0, 1);
  },

  /**
   * Absolute tick the footprint is noticed if left alone. Nastier intrusions
   * and better-watched hosts shorten the window.
   */
  noticeAtTick(opts: {
    writtenTick: number;
    severity: number;
    securityLevel: SecurityLevel;
  }): number {
    const delay =
      this.BASE_NOTICE_TICKS -
      opts.severity * 300 -
      (opts.securityLevel - 1) * 20;
    return opts.writtenTick + Math.max(this.MIN_NOTICE_TICKS, Math.round(delay));
  },

  /** Persistent heat applied the moment a footprint is noticed. */
  heatFor(severity: number): number {
    return Math.round(6 + severity * 18);
  },

  /**
   * Trace preloaded onto the NEXT breach of a host, from its noticed +
   * unscrubbed player logs. Zero until something is actually noticed; scrubbing
   * clears it. Capped so it's a handicap, never an instant game-over.
   */
  preloadFor(logs: LogEntry[]): number {
    const total = logs
      .filter((l) => l.player && l.noticed && !l.deleted)
      .reduce((sum, l) => sum + Math.round((l.severity ?? 0) * 22), 0);
    return clamp(total, 0, this.MAX_PRELOAD);
  },

  /** Player footprints still on a host that haven't been scrubbed. */
  unscrubbedPlayerLogs(logs: LogEntry[]): LogEntry[] {
    return logs.filter((l) => l.player && !l.deleted);
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
