import { describe, it, expect } from 'vitest';
import { LogEngine } from './LogEngine';
import type { EvidenceKind, LogEntry } from '../types/network';

const log = (over: Partial<LogEntry>): LogEntry => ({
  id: 'l1',
  timestamp: 0,
  sourceIp: '10.0.0.1',
  action: 'test',
  deleted: false,
  ...over,
});

describe('LogEngine.severityFor', () => {
  it('rates a root shell worse than a bounced connection', () => {
    const shell = LogEngine.severityFor({ accessGranted: true, securityLevel: 1 });
    const knock = LogEngine.severityFor({ accessGranted: false, securityLevel: 1 });
    expect(shell).toBeGreaterThan(knock);
  });

  it('rates the same act more severe on a better-watched host', () => {
    const low = LogEngine.severityFor({ accessGranted: true, securityLevel: 1 });
    const high = LogEngine.severityFor({ accessGranted: true, securityLevel: 5 });
    expect(high).toBeGreaterThan(low);
  });

  it('never exceeds 1', () => {
    expect(
      LogEngine.severityFor({ accessGranted: true, securityLevel: 5 }),
    ).toBeLessThanOrEqual(1);
  });
});

describe('LogEngine.noticeAtTick', () => {
  it('notices nastier intrusions sooner', () => {
    const mild = LogEngine.noticeAtTick({
      writtenTick: 1000,
      severity: 0.2,
      securityLevel: 1,
    });
    const nasty = LogEngine.noticeAtTick({
      writtenTick: 1000,
      severity: 1,
      securityLevel: 1,
    });
    expect(nasty).toBeLessThan(mild);
  });

  it('notices on better-watched hosts sooner', () => {
    const low = LogEngine.noticeAtTick({
      writtenTick: 1000,
      severity: 0.5,
      securityLevel: 1,
    });
    const high = LogEngine.noticeAtTick({
      writtenTick: 1000,
      severity: 0.5,
      securityLevel: 5,
    });
    expect(high).toBeLessThan(low);
  });

  it('always leaves a scrub window (min floor from write tick)', () => {
    const t = LogEngine.noticeAtTick({
      writtenTick: 1000,
      severity: 1,
      securityLevel: 5,
    });
    expect(t - 1000).toBeGreaterThanOrEqual(LogEngine.MIN_NOTICE_TICKS);
  });
});

describe('LogEngine.heatFor', () => {
  it('scales heat with severity', () => {
    expect(LogEngine.heatFor(1)).toBeGreaterThan(LogEngine.heatFor(0.2));
  });
});

describe('LogEngine.preloadFor', () => {
  it('is zero until a print is noticed', () => {
    const logs = [log({ player: true, severity: 1, noticed: false })];
    expect(LogEngine.preloadFor(logs)).toBe(0);
  });

  it('preloads from noticed, unscrubbed player prints only', () => {
    const logs = [
      log({ id: 'a', player: true, severity: 0.5, noticed: true }),
      log({ id: 'b', player: true, severity: 0.5, noticed: true, deleted: true }),
      log({ id: 'c', player: false, severity: 1, noticed: true }),
    ];
    // Only 'a' counts: 0.5 * 22 ≈ 11.
    expect(LogEngine.preloadFor(logs)).toBe(11);
  });

  it('caps the total preload', () => {
    const logs = Array.from({ length: 10 }, (_, i) =>
      log({ id: `l${i}`, player: true, severity: 1, noticed: true }),
    );
    expect(LogEngine.preloadFor(logs)).toBe(LogEngine.MAX_PRELOAD);
  });

  it('scrubbing (deleted) removes the preload', () => {
    const logs = [
      log({ player: true, severity: 1, noticed: true, deleted: true }),
    ];
    expect(LogEngine.preloadFor(logs)).toBe(0);
  });
});

describe('LogEngine.unscrubbedPlayerLogs', () => {
  it('returns only the player prints still present', () => {
    const logs = [
      log({ id: 'a', player: true }),
      log({ id: 'b', player: true, deleted: true }),
      log({ id: 'c', player: false }),
    ];
    const out = LogEngine.unscrubbedPlayerLogs(logs);
    expect(out.map((l) => l.id)).toEqual(['a']);
  });
});

// ── recursive rank-gated trace (the pursuer's chain walk) ────────────────────

describe('LogEngine.hopLogState', () => {
  it('maps a player log to its trace state', () => {
    expect(LogEngine.hopLogState(undefined)).toBe('none');
    expect(LogEngine.hopLogState(log({ player: false }))).toBe('none');
    expect(LogEngine.hopLogState(log({ player: true }))).toBe('clean');
    expect(LogEngine.hopLogState(log({ player: true, deleted: true }))).toBe('deleted');
    expect(LogEngine.hopLogState(log({ player: true, overwritten: true }))).toBe('overwritten');
  });
});

describe('LogEngine.passesHop', () => {
  const R = LogEngine.OVERWRITE_RECOVER_RANK;
  it('a clean log always lets the tracer through', () => {
    expect(LogEngine.passesHop('clean', 0).passes).toBe(true);
  });
  it('no footprint = cold trail', () => {
    expect(LogEngine.passesHop('none', 999).passes).toBe(false);
  });
  it('a deleted log stops an ordinary tracer but an elite one undeletes it', () => {
    expect(LogEngine.passesHop('deleted', LogEngine.UNDELETE_RANK - 1).passes).toBe(false);
    expect(LogEngine.passesHop('deleted', LogEngine.UNDELETE_RANK).passes).toBe(true);
  });
  it('an overwritten log diverts an ordinary tracer and is recovered only by an elite', () => {
    const low = LogEngine.passesHop('overwritten', R - 1);
    expect(low.passes).toBe(false);
    expect(low.redirected).toBe(true); // framed — follows the decoy
    expect(LogEngine.passesHop('overwritten', R).passes).toBe(true);
  });
});

describe('LogEngine.traceLog', () => {
  const route = ['gateway', 'isp-a', 'corp-b', 'bank-t']; // source → target
  const stateMap = (m: Record<string, 'clean' | 'deleted' | 'overwritten' | 'none'>) =>
    (id: string) => m[id] ?? 'none';

  it('reaches the gateway (caught) when every hop is clean', () => {
    const out = LogEngine.traceLog(
      route,
      stateMap({ 'isp-a': 'clean', 'corp-b': 'clean', 'bank-t': 'clean' }),
      0,
    );
    expect(out.outcome).toBe('caught');
    expect(out.at).toBe('gateway');
  });

  it('goes cold at the deepest scrubbed hop (weakest link)', () => {
    // corp-b deleted → an ordinary tracer stalls there, never reaching home.
    const out = LogEngine.traceLog(
      route,
      stateMap({ 'isp-a': 'clean', 'corp-b': 'deleted', 'bank-t': 'clean' }),
      LogEngine.UNDELETE_RANK - 1,
    );
    expect(out.outcome).toBe('cold');
    expect(out.at).toBe('corp-b');
  });

  it('an elite pursuer undeletes and still gets home', () => {
    const out = LogEngine.traceLog(
      route,
      stateMap({ 'isp-a': 'deleted', 'corp-b': 'deleted', 'bank-t': 'deleted' }),
      LogEngine.OVERWRITE_RECOVER_RANK,
    );
    expect(out.outcome).toBe('caught');
  });

  it('an overwritten hop frames the decoy against an ordinary pursuer', () => {
    const out = LogEngine.traceLog(
      route,
      stateMap({ 'isp-a': 'clean', 'corp-b': 'overwritten', 'bank-t': 'clean' }),
      LogEngine.OVERWRITE_RECOVER_RANK - 1,
    );
    expect(out.outcome).toBe('framed');
    expect(out.at).toBe('corp-b');
  });

  it('but an elite pursuer sees through the overwrite and reaches home', () => {
    const out = LogEngine.traceLog(
      route,
      stateMap({ 'isp-a': 'clean', 'corp-b': 'overwritten', 'bank-t': 'clean' }),
      LogEngine.OVERWRITE_RECOVER_RANK,
    );
    expect(out.outcome).toBe('caught');
  });
});

describe('LogEngine.falsify', () => {
  it('overwrites the source to the decoy and clears deleted', () => {
    const f = LogEngine.falsify(log({ player: true, deleted: true, sourceIp: '10.0.0.1' }), '9.9.9.9');
    expect(f.overwritten).toBe(true);
    expect(f.deleted).toBe(false);
    expect(f.sourceIp).toBe('9.9.9.9');
  });
});

describe('LogEngine — the scrubber evidence ladder', () => {
  const VERSIONS = [1, 2, 3, 4] as const;

  it('maps every catalogue version to a rung', () => {
    for (const v of VERSIONS) {
      expect(LogEngine.EVIDENCE_LADDER).toContain(LogEngine.evidenceFor(v));
    }
  });

  it('reaches every rung — no unbuyable top and no unused bottom', () => {
    const reached = new Set(VERSIONS.map((v) => LogEngine.evidenceFor(v)));
    expect(reached.size).toBe(LogEngine.EVIDENCE_LADDER.length);
  });

  it('treats a missing or nonsense version as the clumsiest scrub', () => {
    expect(LogEngine.evidenceFor(undefined)).toBe('emptied');
    expect(LogEngine.evidenceFor(0)).toBe('emptied');
    expect(LogEngine.evidenceFor(-3)).toBe('emptied');
    expect(LogEngine.evidenceFor(NaN)).toBe('emptied');
  });

  it('clamps a version above the ladder instead of inventing a rung', () => {
    expect(LogEngine.evidenceFor(99)).toBe('sealed');
  });

  it('raises the recovery bar monotonically up the ladder', () => {
    const ranks = LogEngine.EVIDENCE_LADDER.map((k) => LogEngine.recoverRankFor(k));
    for (let i = 1; i < ranks.length; i += 1) {
      expect(ranks[i]!).toBeGreaterThan(ranks[i - 1]!);
    }
  });

  it('the load-bearing gradient: the bottom rung is followable and the top is not', () => {
    // This is the whole feature. An ordinary pursuer walks straight through a
    // cheap scrub; nobody at any rank gets through the top one.
    const ordinary = LogEngine.UNDELETE_RANK;
    expect(LogEngine.passesHop('emptied', ordinary).passes).toBe(true);
    expect(LogEngine.passesHop('sealed', ordinary).passes).toBe(false);
    expect(LogEngine.passesHop('sealed', 10_000).passes).toBe(false);
  });

  it('an elite pursuer finds the seam in a closed gap but not a sealed one', () => {
    expect(LogEngine.passesHop('closed', 80).passes).toBe(true);
    expect(LogEngine.passesHop('closed', 79).passes).toBe(false);
    expect(LogEngine.passesHop('sealed', 80).passes).toBe(false);
  });

  it('never redirects on a scrubbed hop — that is falsify, not the ladder', () => {
    for (const k of LogEngine.EVIDENCE_LADDER) {
      expect(LogEngine.passesHop(k, 0).redirected).toBe(false);
      expect(LogEngine.passesHop(k, 999).redirected).toBe(false);
    }
  });

  it('only the bottom two rungs leave an anomaly a host can still notice', () => {
    expect(LogEngine.leavesAnomaly('emptied')).toBe(true);
    expect(LogEngine.leavesAnomaly('blanked')).toBe(true);
    expect(LogEngine.leavesAnomaly('closed')).toBe(false);
    expect(LogEngine.leavesAnomaly('sealed')).toBe(false);
  });

  it('a better scrubber is never worse on any axis', () => {
    for (let i = 1; i < VERSIONS.length; i += 1) {
      const lo = LogEngine.evidenceFor(VERSIONS[i - 1]!);
      const hi = LogEngine.evidenceFor(VERSIONS[i]!);
      expect(LogEngine.recoverRankFor(hi)).toBeGreaterThanOrEqual(
        LogEngine.recoverRankFor(lo),
      );
      // An anomaly can disappear going up the ladder, never appear.
      if (!LogEngine.leavesAnomaly(lo)) {
        expect(LogEngine.leavesAnomaly(hi)).toBe(false);
      }
    }
  });

  it('re-scrubbing with a better tool upgrades what you left', () => {
    expect(LogEngine.bestEvidence('emptied', 'sealed')).toBe('sealed');
    expect(LogEngine.bestEvidence('sealed', 'emptied')).toBe('sealed');
    expect(LogEngine.bestEvidence('closed', 'closed')).toBe('closed');
  });

  it('re-scrubbing with a worse tool never downgrades it', () => {
    expect(LogEngine.bestEvidence('sealed', 'emptied')).toBe('sealed');
    expect(LogEngine.bestEvidence('closed', 'blanked')).toBe('closed');
  });

  describe('a scrubbed print keeps its kind through the pursuer walk', () => {
    const scrubbed = (evidence?: EvidenceKind): LogEntry =>
      log({ player: true, deleted: true, evidence });

    it('resolves a scrubbed log to its kind', () => {
      expect(LogEngine.hopLogState(scrubbed('emptied'))).toBe('emptied');
      expect(LogEngine.hopLogState(scrubbed('sealed'))).toBe('sealed');
    });

    it('falls back to the pre-ladder alias when there is no kind', () => {
      expect(LogEngine.hopLogState(scrubbed(undefined))).toBe('deleted');
    });

    it('an unscrubbed or foreign print is unaffected', () => {
      expect(LogEngine.hopLogState(log({ player: true }))).toBe('clean');
      expect(LogEngine.hopLogState(log({ player: false }))).toBe('none');
    });
  });

  describe('pre-ladder saves are unchanged, on BOTH axes', () => {
    it('the legacy recovery threshold is exactly the historical one', () => {
      expect(LogEngine.recoverRankFor(undefined)).toBe(LogEngine.UNDELETE_RANK);
      expect(LogEngine.passesHop('deleted', LogEngine.UNDELETE_RANK).passes).toBe(true);
      expect(LogEngine.passesHop('deleted', LogEngine.UNDELETE_RANK - 1).passes).toBe(
        false,
      );
    });

    it('a legacy scrub leaves NO anomaly — an old save cannot become more dangerous', () => {
      // Deliberately asymmetric with recoverRankFor: the old flat delete cleared
      // the notice and the preload outright, and it must keep doing so.
      expect(LogEngine.leavesAnomaly(undefined)).toBe(false);
      const legacy = log({ player: true, deleted: true, noticed: true, severity: 1 });
      expect(LogEngine.preloadFor([legacy])).toBe(0);
      expect(LogEngine.stillNoticeable({ ...legacy, noticed: false })).toBe(false);
    });
  });

  describe('anomalies still bite, at a fraction', () => {
    const print = (evidence: EvidenceKind) =>
      log({ player: true, deleted: true, noticed: true, severity: 1, evidence });

    it('a cheaply-scrubbed noticed print still preloads trace', () => {
      expect(LogEngine.preloadFor([print('emptied')])).toBeGreaterThan(0);
      expect(LogEngine.preloadFor([print('blanked')])).toBeGreaterThan(0);
    });

    it('but less than an untouched one', () => {
      const untouched = log({ player: true, noticed: true, severity: 1 });
      expect(LogEngine.preloadFor([print('emptied')])).toBeLessThan(
        LogEngine.preloadFor([untouched]),
      );
    });

    it('a well-scrubbed print preloads nothing at all', () => {
      expect(LogEngine.preloadFor([print('closed')])).toBe(0);
      expect(LogEngine.preloadFor([print('sealed')])).toBe(0);
    });

    it('a cheap scrub is a delay, not an erasure', () => {
      const pending = log({ player: true, deleted: true, evidence: 'blanked' });
      expect(LogEngine.stillNoticeable(pending)).toBe(true);
      const good = log({ player: true, deleted: true, evidence: 'sealed' });
      expect(LogEngine.stillNoticeable(good)).toBe(false);
    });

    it('an already-noticed print is not noticed twice', () => {
      const seen = log({
        player: true,
        deleted: true,
        evidence: 'emptied',
        noticed: true,
      });
      expect(LogEngine.stillNoticeable(seen)).toBe(false);
    });

    it('a falsified print is never re-noticed — LogForge is the other verb', () => {
      const framed = log({ player: true, overwritten: true });
      expect(LogEngine.stillNoticeable(framed)).toBe(false);
    });
  });
});
