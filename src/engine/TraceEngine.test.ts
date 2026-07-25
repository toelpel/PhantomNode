import { describe, it, expect } from 'vitest';
import { TraceEngine, ACTION_TRACE_COST } from './TraceEngine';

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

  it('slows the trace more when hops are ones you control', () => {
    const plain = TraceEngine.routeMitigation(4, 0);
    const held = TraceEngine.routeMitigation(4, 3);
    expect(held).toBeLessThan(plain);
  });

  it('each controlled hop slows further than the last', () => {
    const none = TraceEngine.routeMitigation(4, 0);
    const one = TraceEngine.routeMitigation(4, 1);
    expect(one).toBeLessThan(none);
    expect(TraceEngine.routeMitigation(4, 2)).toBeLessThan(one);
  });

  it('a controlled route is dramatically safer than an all-random one (~10x)', () => {
    // Account-on-hop: a hop you own barely-vs-hard is the whole mechanic.
    const random = TraceEngine.routeMitigation(5, 0); // 4 uncontrolled hops
    const owned = TraceEngine.routeMitigation(5, 4); // 4 controlled hops
    expect(owned).toBeLessThan(random * 0.6);
    // The per-hop weight asymmetry is ~10×: swapping one random hop for a
    // controlled one moves the divisor ten times as much.
    const dRandom = 1 / TraceEngine.routeMitigation(2, 0) - 1; // one random hop
    const dCtrl = 1 / TraceEngine.routeMitigation(2, 1) - 1; // one controlled hop
    expect(dCtrl / dRandom).toBeGreaterThan(8);
  });

  it('an all-random route barely slows the trace at all', () => {
    // Four uncontrolled hops shave well under 20% — lazy routing is dangerous.
    expect(TraceEngine.routeMitigation(5, 0)).toBeGreaterThan(0.8);
  });
});

describe('TraceEngine.hopControlled — a way into the hop', () => {
  const T = 100;
  it('counts a live foothold', () => {
    expect(TraceEngine.hopControlled({ plantedTick: 0, expiresTick: T + 50 }, undefined, T)).toBe(
      true,
    );
  });
  it('does not count an expired foothold', () => {
    expect(TraceEngine.hopControlled({ plantedTick: 0, expiresTick: T - 1 }, undefined, T)).toBe(
      false,
    );
  });
  it('counts a held credential (never-rotating or not-yet-cold)', () => {
    expect(TraceEngine.hopControlled(undefined, { serverId: 'x', quality: 1 }, T)).toBe(true);
    expect(
      TraceEngine.hopControlled(undefined, { serverId: 'x', quality: 1, rotatesAtTick: T + 5 }, T),
    ).toBe(true);
  });
  it('does not count a cold (rotated) credential', () => {
    expect(
      TraceEngine.hopControlled(undefined, { serverId: 'x', quality: 1, rotatesAtTick: T - 1 }, T),
    ).toBe(false);
  });
  it('is false with neither', () => {
    expect(TraceEngine.hopControlled(undefined, undefined, T)).toBe(false);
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

describe('TraceEngine.modemTransferFactor', () => {
  it('is full price on the stock board and cheaper with throughput', () => {
    expect(TraceEngine.modemTransferFactor(1)).toBe(1);
    expect(TraceEngine.modemTransferFactor(2)).toBeLessThan(1);
  });

  it('improves monotonically and floors at half, so copying is never free', () => {
    const vals = [1, 2, 3, 4, 5, 6, 7, 8].map((l) =>
      TraceEngine.modemTransferFactor(l),
    );
    for (let i = 1; i < vals.length; i++) {
      expect(vals[i]!).toBeLessThanOrEqual(vals[i - 1]!);
    }
    expect(TraceEngine.modemTransferFactor(99)).toBe(0.5);
    expect(TraceEngine.modemTransferFactor(8)).toBeGreaterThanOrEqual(0.5);
  });

  it('treats junk levels as the stock board', () => {
    expect(TraceEngine.modemTransferFactor(0)).toBe(1);
    expect(TraceEngine.modemTransferFactor(-2)).toBe(1);
  });

  it('a maxed modem lets you pull roughly twice as much before the same spike', () => {
    const stock = ACTION_TRACE_COST.download * TraceEngine.modemTransferFactor(1);
    const maxed = ACTION_TRACE_COST.download * TraceEngine.modemTransferFactor(8);
    expect(stock / maxed).toBeGreaterThanOrEqual(1.9);
  });
});

describe('TraceEngine.encryptionMitigation', () => {
  it('is neutral on the stock board and improves per level', () => {
    expect(TraceEngine.encryptionMitigation(1)).toBe(1);
    expect(TraceEngine.encryptionMitigation(2)).toBeCloseTo(0.95, 5);
    expect(TraceEngine.encryptionMitigation(5)).toBeCloseTo(0.8, 5);
  });

  it('is monotonically better and floors out, so it can never zero a trace', () => {
    const vals = [1, 2, 3, 4, 5, 6, 7, 8].map((l) =>
      TraceEngine.encryptionMitigation(l),
    );
    for (let i = 1; i < vals.length; i++) {
      expect(vals[i]!).toBeLessThan(vals[i - 1]!);
    }
    expect(TraceEngine.encryptionMitigation(8)).toBeGreaterThanOrEqual(0.65);
    expect(TraceEngine.encryptionMitigation(99)).toBe(0.65);
  });

  it('treats junk levels as the stock board', () => {
    expect(TraceEngine.encryptionMitigation(0)).toBe(1);
    expect(TraceEngine.encryptionMitigation(-4)).toBe(1);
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

describe('TraceEngine.blackoutMitigation (ICS)', () => {
  const route = ['gateway', 'hopA', 'hopB', 'target'];

  it('is a no-op when nothing is darkened', () => {
    expect(TraceEngine.blackoutMitigation(route, new Set())).toBe(1);
    expect(TraceEngine.blackoutMitigation(route, new Set(['elsewhere']))).toBe(1);
  });

  it('reduces the trace once per darkened route node', () => {
    const one = TraceEngine.blackoutMitigation(route, new Set(['target']));
    const two = TraceEngine.blackoutMitigation(route, new Set(['target', 'hopA']));
    expect(one).toBeLessThan(1);
    expect(two).toBeLessThan(one);
  });

  it('never drops below the floor even when the whole route is dark', () => {
    const all = TraceEngine.blackoutMitigation(route, new Set(route));
    expect(all).toBeGreaterThanOrEqual(0.5);
  });

  it('only counts nodes that are actually on the route', () => {
    // A darkened node the route does not touch has no effect.
    expect(TraceEngine.blackoutMitigation(route, new Set(['offRoute']))).toBe(1);
  });
});
