import { describe, it, expect } from 'vitest';
import { LogEngine } from './LogEngine';
import type { LogEntry } from '../types/network';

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
