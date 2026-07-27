import type { EvidenceKind, LogEntry, SecurityLevel } from '../types/network';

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
      .filter((l) => l.player && l.noticed && (!l.deleted || this.leavesAnomaly(l.evidence)))
      .reduce((sum, l) => {
        // A cheap scrub still leaves a gap the host is suspicious of, at a
        // fraction of what an untouched print costs.
        const mult = l.deleted ? this.ANOMALY_SEVERITY_MULT : 1;
        return sum + Math.round((l.severity ?? 0) * 22 * mult);
      }, 0);
    return clamp(total, 0, this.MAX_PRELOAD);
  },

  /**
   * Can this footprint still be noticed? An untouched print always can; a
   * scrubbed one only if the scrub left an anomaly behind (the bottom two rungs).
   * This is what makes a cheap scrubber a delay rather than an erasure.
   */
  stillNoticeable(log: LogEntry): boolean {
    if (!log.player || log.noticed) return false;
    if (log.overwritten) return false;
    return !log.deleted || this.leavesAnomaly(log.evidence);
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

  /** Pursuer rank needed to undelete a plainly-deleted log (the v2 threshold). */
  UNDELETE_RANK: 40,
  /** Higher rank needed to see through an overwritten (falsified) log. */
  OVERWRITE_RECOVER_RANK: 75,

  // ── The scrubber ladder: version → evidence → consequence ─────────────────
  //
  // Uplink's LogDeleter versions changed WHAT YOU LEAVE, not how fast you left
  // it. Ours differed only in speed, and two of them advertised effects nothing
  // implemented. Two things follow from the kind, and both come off one table:
  //
  //   emptied  contents wiped, the row still there   ordinary pursuer recovers it
  //   blanked  a deliberate-looking gap              a good pursuer recovers it
  //   closed   gap closed, records renumbered        only an elite finds the seam
  //   sealed   closed and the neighbours re-timed    nothing to find
  //
  // The first two leave an ANOMALY: a host can still spot that its records were
  // touched, so a cheap scrub is a delay rather than an erasure. The last two
  // clear the notice outright.

  /** Weakest first. A higher-version scrubber is never worse on any axis. */
  EVIDENCE_LADDER: ['emptied', 'blanked', 'closed', 'sealed'] as EvidenceKind[],

  /** Pursuer rank that can recover the trail from each kind. */
  RECOVER_RANK: {
    emptied: 15,
    blanked: 40,
    closed: 80,
    sealed: Number.POSITIVE_INFINITY,
  } as Record<EvidenceKind, number>,

  /**
   * The kind a scrubber of this version leaves. An unknown/absent version is the
   * clumsiest case, and a version above the ladder clamps to its top rather than
   * inventing a rung.
   */
  evidenceFor(version: number | undefined): EvidenceKind {
    const v = Math.floor(version ?? 0);
    if (!Number.isFinite(v) || v < 1) return 'emptied';
    return this.EVIDENCE_LADDER[Math.min(v, this.EVIDENCE_LADDER.length) - 1]!;
  },

  /**
   * The kind a footprint scrubbed before this ladder existed reads as. Chosen so
   * its recovery threshold IS the historical `UNDELETE_RANK`: an existing save
   * behaves exactly as it did, neither safer nor harsher.
   */
  LEGACY_EVIDENCE: 'blanked' as EvidenceKind,

  /** Rank needed to recover a scrubbed footprint of this kind. */
  recoverRankFor(kind: EvidenceKind | undefined): number {
    return this.RECOVER_RANK[kind ?? this.LEGACY_EVIDENCE];
  },

  /**
   * Does this kind leave something a host can still notice was tampered with?
   *
   * Deliberately asymmetric with `recoverRankFor`: an ABSENT kind means a
   * footprint scrubbed before this ladder existed, and it leaves no anomaly —
   * because the old flat delete cleared the notice and the trace preload
   * outright, and an existing save must not silently become more dangerous.
   * (`recoverRankFor` substitutes the legacy kind instead, because there the
   * legacy threshold and `blanked`'s threshold are the same number, so the
   * substitution changes nothing.) Each side preserves the old behaviour; only
   * newly-scrubbed prints, which carry a kind, get the new consequence.
   */
  leavesAnomaly(kind: EvidenceKind | undefined): boolean {
    return kind === 'emptied' || kind === 'blanked';
  },

  /** How much of the original severity an anomaly still carries once noticed. */
  ANOMALY_SEVERITY_MULT: 0.45,

  /** Ladder position, weakest = 0. Used to decide whether a re-scrub improves. */
  evidenceRank(kind: EvidenceKind | undefined): number {
    return this.EVIDENCE_LADDER.indexOf(kind ?? this.LEGACY_EVIDENCE);
  },

  /**
   * The better of two kinds. Re-scrubbing a host with a newer tool upgrades what
   * you left rather than doing nothing — which is what makes buying v4 a reason
   * to go back and tidy up your early, sloppy work.
   */
  bestEvidence(a: EvidenceKind | undefined, b: EvidenceKind | undefined): EvidenceKind {
    return this.evidenceRank(a) >= this.evidenceRank(b)
      ? (a ?? this.LEGACY_EVIDENCE)
      : (b ?? this.LEGACY_EVIDENCE);
  },

  /**
   * Map a hop's player log (if any) to its trace state. A scrubbed log resolves
   * to its evidence KIND rather than a flat 'deleted', so the pursuer walk gates
   * on how well it was scrubbed. `'deleted'` is retained as the pre-ladder alias.
   */
  hopLogState(log: LogEntry | undefined): HopLogState {
    if (!log || !log.player) return 'none';
    if (log.overwritten) return 'overwritten';
    if (log.deleted) return log.evidence ?? 'deleted';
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
      case 'emptied':
      case 'blanked':
      case 'closed':
      case 'sealed':
        return { passes: rank >= this.recoverRankFor(state), redirected: false };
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

/**
 * A hop's log state as the pursuer's chain walk sees it. The four evidence kinds
 * are the scrubbed states; `'deleted'` is kept as the pre-ladder alias so a
 * footprint scrubbed before this existed still resolves.
 */
export type HopLogState =
  | 'clean'
  | 'deleted'
  | 'overwritten'
  | 'none'
  | EvidenceKind;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
