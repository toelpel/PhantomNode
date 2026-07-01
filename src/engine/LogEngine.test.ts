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
