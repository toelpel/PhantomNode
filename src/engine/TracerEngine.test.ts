import { describe, it, expect } from 'vitest';
import { TracerEngine, TICKS_PER_HOP } from './TracerEngine';
import { LogEngine, type HopLogState } from './LogEngine';

/**
 * The pursuer walks the saved route hop-by-hop, only through hops it can pass,
 * and reaching the gateway is a catch. Progress is monotonic — you must scrub a
 * hop before it arrives.
 */

const route = ['gateway', 'isp-a', 'corp-b', 'bank-t']; // source → target
const stateMap =
  (m: Record<string, HopLogState>) =>
  (id: string): HopLogState =>
    m[id] ?? 'clean';

// Enough ticks to walk the whole route (3 gated hops: bank-t, corp-b, isp-a).
const ALL = TICKS_PER_HOP * 4;

describe('TracerEngine — walking the route', () => {
  it('reaches the gateway (caught) over an all-clean route', () => {
    const t = TracerEngine.spawn('t1', route, 0, 0);
    const out = TracerEngine.advance(t, ALL, stateMap({}));
    expect(out.caught).toBe(true);
  });

  it('advances one hop per TICKS_PER_HOP, not instantly', () => {
    const t = TracerEngine.spawn('t1', route, 0, 0);
    const after1 = TracerEngine.advance(t, TICKS_PER_HOP, stateMap({}));
    expect(after1.passed).toBe(1);
    expect(after1.caught).toBe(false);
  });

  it('stalls at a scrubbed hop it cannot pass (trail cold, never caught)', () => {
    // corp-b deleted; ordinary rank can't undelete → stalls there.
    const t = TracerEngine.spawn('t1', route, LogEngine.UNDELETE_RANK - 1, 0);
    const out = TracerEngine.advance(t, ALL, stateMap({ 'corp-b': 'deleted' }));
    expect(out.caught).toBe(false);
    expect(out.stalledAt).toBe('corp-b');
  });

  it('an elite pursuer undeletes and still gets home', () => {
    const t = TracerEngine.spawn('t1', route, LogEngine.OVERWRITE_RECOVER_RANK, 0);
    const out = TracerEngine.advance(t, ALL, stateMap({ 'corp-b': 'deleted', 'isp-a': 'deleted' }));
    expect(out.caught).toBe(true);
  });

  it('scrubbing the NEXT hop before it arrives stalls the tracer', () => {
    // Walk one hop (past bank-t), then scrub corp-b (still ahead) → stalls.
    const t = TracerEngine.spawn('t1', route, LogEngine.UNDELETE_RANK - 1, 0);
    const mid = TracerEngine.advance(t, TICKS_PER_HOP, stateMap({}));
    expect(mid.passed).toBe(1);
    const out = TracerEngine.advance(mid, ALL, stateMap({ 'corp-b': 'deleted' }));
    expect(out.caught).toBe(false);
    expect(out.stalledAt).toBe('corp-b');
  });

  it('is monotonic — scrubbing a hop it already passed does not retreat it', () => {
    // Let it pass bank-t + corp-b, then scrub bank-t (already behind it).
    const t = TracerEngine.spawn('t1', route, LogEngine.UNDELETE_RANK - 1, 0);
    const mid = TracerEngine.advance(t, TICKS_PER_HOP * 2, stateMap({}));
    expect(mid.passed).toBe(2);
    const out = TracerEngine.advance(mid, ALL, stateMap({ 'bank-t': 'deleted' }));
    expect(out.passed).toBeGreaterThanOrEqual(2); // never goes backwards
    expect(out.caught).toBe(true); // isp-a still clean → home
  });

  it('currentNode walks target → gateway as it advances', () => {
    const t = TracerEngine.spawn('t1', route, 0, 0);
    expect(TracerEngine.currentNode(t)).toBe('bank-t');
    const after1 = TracerEngine.advance(t, TICKS_PER_HOP, stateMap({}));
    expect(TracerEngine.currentNode(after1)).toBe('corp-b');
  });
});
