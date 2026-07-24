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

  // ── Recursive, rank-gated trace (the pursuer's chain walk) ─────────────────
  //
  // Uplink's TraceLog: a pursuer walks the bounce chain target→source, reading
  // each hop's log for where the call came from, and stops where the trail goes
  // cold. Your protection is only as strong as the *weakest unscrubbed hop*.
  //
  //   clean       → the log is right there; the tracer follows it.
  //   deleted     → stops an ordinary tracer; an elite one UNDELETES it.
  //   overwritten → DIVERTS an ordinary tracer to the planted source (framing);
  //                 an elite pursuer RECOVERS the true origin.
  //   none        → no player footprint here; the trail is cold.

  /** Pursuer rank needed to undelete a plainly-deleted log. */
  UNDELETE_RANK: 40,
  /** Higher rank needed to see through an overwritten (falsified) log. */
  OVERWRITE_RECOVER_RANK: 75,

  /** Map a hop's player log (if any) to its trace state. */
  hopLogState(log: LogEntry | undefined): HopLogState {
    if (!log || !log.player) return 'none';
    if (log.overwritten) return 'overwritten';
    if (log.deleted) return 'deleted';
    return 'clean';
  },

  /** Can a pursuer of `rank` follow the trail through a hop in this state? */
  passesHop(state: HopLogState, rank: number): { passes: boolean; redirected: boolean } {
    switch (state) {
      case 'clean':
        return { passes: true, redirected: false };
      case 'none':
        return { passes: false, redirected: false };
      case 'deleted':
        return { passes: rank >= this.UNDELETE_RANK, redirected: false };
      case 'overwritten':
        return rank >= this.OVERWRITE_RECOVER_RANK
          ? { passes: true, redirected: false }
          : { passes: false, redirected: true };
    }
  },

  /**
   * Walk the bounce chain target→source and report where the trail ends:
   *   caught → reached your gateway (route[0]); you're identified.
   *   cold   → a scrubbed hop broke the trail (safe, at `at`).
   *   framed → an overwritten hop diverted the pursuer to the decoy (at `at`).
   * `stateOf(id)` yields each hop's log state (see hopLogState).
   */
  traceLog(
    route: string[],
    stateOf: (serverId: string) => HopLogState,
    rank: number,
  ): { outcome: 'caught' | 'cold' | 'framed'; at: string | null } {
    // The tracer reads the target's log then each hop back, but never the
    // gateway itself (route[0]) — reaching it IS being caught.
    for (let i = route.length - 1; i >= 1; i--) {
      const r = this.passesHop(stateOf(route[i]!), rank);
      if (!r.passes) {
        return { outcome: r.redirected ? 'framed' : 'cold', at: route[i]! };
      }
    }
    return { outcome: 'caught', at: route[0] ?? null };
  },

  /** Overwrite a footprint to blame `decoyIp` — survives undelete, diverts an
   *  ordinary tracer. The falsify-source primitive #171 frame_user consumes. */
  falsify(log: LogEntry, decoyIp: string): LogEntry {
    return { ...log, overwritten: true, deleted: false, sourceIp: decoyIp };
  },
};

/** A hop's log state as the pursuer's chain walk sees it. */
export type HopLogState = 'clean' | 'deleted' | 'overwritten' | 'none';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
