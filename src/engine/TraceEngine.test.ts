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

describe('TraceEngine.dwellMultiplier', () => {
  it('is 1 at connect and climbs with dwell time', () => {
    expect(TraceEngine.dwellMultiplier(0)).toBe(1);
    expect(TraceEngine.dwellMultiplier(20)).toBeGreaterThan(1);
    expect(TraceEngine.dwellMultiplier(50)).toBeGreaterThan(
      TraceEngine.dwellMultiplier(20),
    );
  });

  it('caps the ramp so it never runs away', () => {
    expect(TraceEngine.dwellMultiplier(100000)).toBe(2.5);
  });

  it('treats negative elapsed as zero', () => {
    expect(TraceEngine.dwellMultiplier(-10)).toBe(1);
  });
});

describe('TraceEngine.phaseFactor', () => {
  it('runs hottest mid-breach, coolest while handshaking', () => {
    expect(TraceEngine.phaseFactor('connecting')).toBeLessThan(
      TraceEngine.phaseFactor('access'),
    );
    expect(TraceEngine.phaseFactor('cleaning')).toBeLessThan(
      TraceEngine.phaseFactor('password'),
    );
  });

  it('defaults unknown phases to 1', () => {
    expect(TraceEngine.phaseFactor('idle')).toBe(1);
  });
});

describe('TraceEngine.effectiveSpeed', () => {
  it('is base × dwell × phase during the front-door phases', () => {
    expect(TraceEngine.effectiveSpeed(2, 0, 'proxies')).toBe(2); // 2×1×1
  });

  it('accelerates as the session drags on while breaking in', () => {
    const early = TraceEngine.effectiveSpeed(1, 0, 'password');
    const late = TraceEngine.effectiveSpeed(1, 60, 'password');
    expect(late).toBeGreaterThan(early);
  });

  it('idles flat once inside (access ignores the dwell ramp)', () => {
    // Post-breach the passive clock is cheap and does NOT accelerate — the
    // player can read around; cost comes from per-action spikes instead.
    const early = TraceEngine.effectiveSpeed(1, 0, 'access');
    const late = TraceEngine.effectiveSpeed(1, 120, 'access');
    expect(late).toBe(early);
  });

  it('access idles slower than actively forcing the front door', () => {
    expect(TraceEngine.effectiveSpeed(1, 30, 'access')).toBeLessThan(
      TraceEngine.effectiveSpeed(1, 30, 'password'),
    );
  });
});

describe('TraceEngine.heatMultiplier', () => {
  it('is 1 when cold and climbs with heat, capped at 1.5', () => {
    expect(TraceEngine.heatMultiplier(0)).toBe(1);
    expect(TraceEngine.heatMultiplier(100)).toBe(1.5);
    expect(TraceEngine.heatMultiplier(50)).toBeCloseTo(1.25, 5);
  });

  it('clamps out-of-range heat', () => {
    expect(TraceEngine.heatMultiplier(-30)).toBe(1);
    expect(TraceEngine.heatMultiplier(500)).toBe(1.5);
  });
});

describe('TraceEngine.backHackOrder', () => {
  it('retreats target-side first, walking back toward home', () => {
    const route = ['gateway', 'isp-a', 'corp-b', 'bank-c'];
    // bank-c is the target (outermost); gateway is never a hop to scrub.
    expect(TraceEngine.backHackOrder(route)).toEqual([
      'bank-c',
      'corp-b',
      'isp-a',
    ]);
  });

  it('excludes the gateway even in a bare route', () => {
    expect(TraceEngine.backHackOrder(['gateway'])).toEqual([]);
  });
});

describe('TraceEngine.uncleanedHops', () => {
  it('lists only hops still holding logs, in retreat order', () => {
    const route = ['gateway', 'isp-a', 'corp-b', 'bank-c'];
    expect(TraceEngine.uncleanedHops(route, ['corp-b'])).toEqual([
      'bank-c',
      'isp-a',
    ]);
  });

  it('is empty once every hop is scrubbed', () => {
    const route = ['gateway', 'isp-a', 'corp-b'];
    expect(TraceEngine.uncleanedHops(route, ['isp-a', 'corp-b'])).toEqual([]);
  });
});

describe('TraceEngine.nextBackHackNode', () => {
  it('is the outermost still-dirty hop', () => {
    const route = ['gateway', 'isp-a', 'corp-b', 'bank-c'];
    expect(TraceEngine.nextBackHackNode(route, [])).toBe('bank-c');
    expect(TraceEngine.nextBackHackNode(route, ['bank-c'])).toBe('corp-b');
  });

  it('is null once the route is fully scrubbed (trace shaken)', () => {
    const route = ['gateway', 'isp-a', 'corp-b'];
    expect(TraceEngine.nextBackHackNode(route, ['isp-a', 'corp-b'])).toBeNull();
  });
});

describe('TraceEngine.escalationStep', () => {
  it('scales with the number of dirty hops', () => {
    expect(TraceEngine.escalationStep(1)).toBe(3);
    expect(TraceEngine.escalationStep(3)).toBe(9);
  });

  it('keeps a floor of one hop so a stray active trace still closes', () => {
    expect(TraceEngine.escalationStep(0)).toBe(3);
  });

  it('a scrubbed hop measurably slows the next tick', () => {
    expect(TraceEngine.escalationStep(2)).toBeLessThan(
      TraceEngine.escalationStep(3),
    );
  });
});

describe('TraceEngine.isGatewayReached', () => {
  it('is true only at full escalation with uncleaned logs', () => {
    expect(TraceEngine.isGatewayReached(100, 1)).toBe(true);
    expect(TraceEngine.isGatewayReached(100, 0)).toBe(false);
    expect(TraceEngine.isGatewayReached(99, 3)).toBe(false);
  });
});
