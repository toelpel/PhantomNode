import { describe, it, expect } from 'vitest';
import { TraceEngine } from './TraceEngine';

describe('TraceEngine.getTraceSpeed', () => {
  it('maps each security level to its base speed', () => {
    expect(TraceEngine.getTraceSpeed(1)).toBe(0.3);
    expect(TraceEngine.getTraceSpeed(3)).toBe(1.0);
    expect(TraceEngine.getTraceSpeed(5)).toBe(3.0);
  });

  it('returns 0 for out-of-range security levels', () => {
    expect(TraceEngine.getTraceSpeed(0)).toBe(0);
    expect(TraceEngine.getTraceSpeed(99)).toBe(0);
    expect(TraceEngine.getTraceSpeed(-1)).toBe(0);
  });
});

describe('TraceEngine.tick', () => {
  it('advances the trace by the given speed', () => {
    expect(TraceEngine.tick(10, 2.5)).toBe(12.5);
  });

  it('clamps at 100', () => {
    expect(TraceEngine.tick(99, 5)).toBe(100);
    expect(TraceEngine.tick(100, 3)).toBe(100);
  });
});

describe('TraceEngine.routeMitigation', () => {
  it('never exceeds 1 (no route is a speed-up)', () => {
    expect(TraceEngine.routeMitigation(1, 0)).toBeLessThanOrEqual(1);
  });

  it('slows the trace more as hops are added', () => {
    const short = TraceEngine.routeMitigation(2, 0);
    const long = TraceEngine.routeMitigation(6, 0);
    expect(long).toBeLessThan(short);
  });

  it('slows the trace more when hops are player-owned', () => {
    const unowned = TraceEngine.routeMitigation(4, 0);
    const owned = TraceEngine.routeMitigation(4, 3);
    expect(owned).toBeLessThan(unowned);
  });
});

describe('TraceEngine.getCurrentTraceNode', () => {
  it('returns null when every non-gateway hop is cleaned', () => {
    const route = ['gateway', 'isp-a', 'corp-b'];
    const cleaned = ['isp-a', 'corp-b'];
    expect(TraceEngine.getCurrentTraceNode(route, cleaned, 50)).toBeNull();
  });

  it('ignores the gateway itself when deciding if anything is dirty', () => {
    const route = ['gateway'];
    expect(TraceEngine.getCurrentTraceNode(route, [], 100)).toBeNull();
  });

  it('walks deeper into the route as escalation climbs', () => {
    const route = ['gateway', 'isp-a', 'corp-b', 'bank-c'];
    const early = TraceEngine.getCurrentTraceNode(route, [], 0);
    const late = TraceEngine.getCurrentTraceNode(route, [], 99);
    // Investigators start at the outermost hop and move toward the gateway.
    expect(early).toBe('bank-c');
    expect(late).not.toBeNull();
  });
});

describe('TraceEngine.isGatewayReached', () => {
  it('is true only at full escalation with uncleaned logs', () => {
    expect(TraceEngine.isGatewayReached(100, 1)).toBe(true);
    expect(TraceEngine.isGatewayReached(100, 0)).toBe(false);
    expect(TraceEngine.isGatewayReached(99, 3)).toBe(false);
  });
});
