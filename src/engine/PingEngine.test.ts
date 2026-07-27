import { describe, it, expect } from 'vitest';
import { PingEngine, PROBES, TTL_START, STREAM_BUDGET_MS } from './PingEngine';
import type { PingWorld } from './PingEngine';
import type { WorldServer } from '../types/network';

/**
 * The measurement half of `ping`, graded on its own.
 *
 * Prior art: `TraceEngine.test.ts` and `SensorEngine.test.ts` — pure modules
 * asserted on their arithmetic and their monotonicity, with no store anywhere
 * near them.
 */

const host = (id: string, ip: string, connections: string[]): WorldServer =>
  ({
    id,
    name: id.toUpperCase(),
    ip,
    type: 'corporate',
    sector: 'logistics',
    securityLevel: 3,
    proxies: 1,
    passwordStrength: 3,
    logs: [],
    connections,
    x: 0,
    y: 0,
  }) as unknown as WorldServer;

// gateway ─ a ─ b ─ c, plus an island with no wire back.
const SERVERS: WorldServer[] = [
  host('gateway', '10.0.0.1', ['a']),
  host('a', '91.12.4.77', ['gateway', 'b']),
  host('b', '77.88.200.55', ['a', 'c']),
  host('c', '203.44.12.9', ['b']),
  host('island', '188.44.77.3', []),
];

const world = (discovered: string[] = ['gateway', 'a']): PingWorld => ({
  servers: SERVERS,
  discoveredIds: discovered,
  worldSeed: 4242,
});

describe('address parsing', () => {
  it('accepts a dotted quad and rejects everything else', () => {
    expect(PingEngine.parseIpv4('8.8.8.8')).toBe('8.8.8.8');
    expect(PingEngine.parseIpv4('255.255.255.255')).toBe('255.255.255.255');
    expect(PingEngine.parseIpv4('256.1.1.1')).toBeNull();
    expect(PingEngine.parseIpv4('1.2.3')).toBeNull();
    expect(PingEngine.parseIpv4('1.2.3.4.5')).toBeNull();
    expect(PingEngine.parseIpv4('gateway')).toBeNull();
    expect(PingEngine.parseIpv4('')).toBeNull();
  });

  it('normalises padded octets, so a padded form cannot be a second address', () => {
    // Otherwise `08.08.08.08` slips past both the special table and the
    // world's own hosts and reports as unallocated.
    expect(PingEngine.parseIpv4('08.08.08.08')).toBe('8.8.8.8');
    expect(PingEngine.parseIpv4('127.000.000.001')).toBe('127.0.0.1');
  });

  it('resolves every loopback spelling to the same address', () => {
    expect(PingEngine.canonicalise('localhost')).toBe('127.0.0.1');
    expect(PingEngine.canonicalise('::1')).toBe('127.0.0.1');
    expect(PingEngine.canonicalise('  LocalHost ')).toBe('127.0.0.1');
    expect(PingEngine.canonicalise('127.0.0.1')).toBe('127.0.0.1');
  });
});

describe('latency and ttl', () => {
  it('rises strictly with distance, on every seed', () => {
    // The guarantee the additive jitter cap exists for. A multiplicative
    // wobble lets a four-hop host out-run a five-hop one on an unlucky seed,
    // and then the number is decoration.
    for (let seed = 0; seed < 200; seed++) {
      for (let hops = 1; hops < 8; hops++) {
        // Probe 0 is deliberately the route-setup outlier and excluded.
        for (let probe = 1; probe < PROBES; probe++) {
          expect(
            PingEngine.latencyMs(hops + 1, seed, probe),
            `seed ${seed} hop ${hops} probe ${probe}`,
          ).toBeGreaterThan(PingEngine.latencyMs(hops, seed, probe));
        }
      }
    }
  });

  it('has a strictly increasing base with no seed in it at all', () => {
    for (let h = 0; h < 10; h++) {
      expect(PingEngine.baseLatencyMs(h + 1)).toBeGreaterThan(PingEngine.baseLatencyMs(h));
    }
  });

  it('opens with the slow probe, the way every real ping does', () => {
    for (let seed = 0; seed < 50; seed++) {
      const t = PingEngine.latencies(3, seed);
      expect(t[0]!).toBeGreaterThan(Math.max(t[1]!, t[2]!, t[3]!));
    }
  });

  it('answers identically for the same host and seed', () => {
    expect(PingEngine.latencies(4, 99)).toEqual(PingEngine.latencies(4, 99));
  });

  it('spends one hop of ttl per relay and never goes negative', () => {
    expect(PingEngine.ttlFor(0)).toBe(TTL_START);
    expect(PingEngine.ttlFor(3)).toBe(TTL_START - 3);
    expect(PingEngine.ttlFor(500)).toBe(0);
    expect(PingEngine.ttlFor(-2)).toBe(TTL_START);
  });
});

describe('classification', () => {
  it('reports usage for a bare ping', () => {
    expect(PingEngine.classify([], world()).kind).toBe('usage');
  });

  it('measures a discovered host and names it', () => {
    const v = PingEngine.classify(['91.12.4.77'], world());
    expect(v.kind).toBe('host');
    if (v.kind !== 'host') return;
    expect(v.name).toBe('A');
    expect(v.hops).toBe(1);
    expect(v.times).toHaveLength(PROBES);
  });

  it('measures an UNDISCOVERED host but refuses to name it', () => {
    // The rule the scanner ladder depends on: an address you obtained is worth
    // something, a name is what the hardware sells.
    const v = PingEngine.classify(['203.44.12.9'], world(['gateway', 'a']));
    expect(v.kind).toBe('host');
    if (v.kind !== 'host') return;
    expect(v.name).toBeNull();
    expect(v.hops).toBe(3);
  });

  it('resolves a name only for a host already discovered', () => {
    expect(PingEngine.classify(['a'], world(['gateway', 'a'])).kind).toBe('host');
    // Same host, not yet found — the name must not resolve.
    expect(PingEngine.classify(['c'], world(['gateway', 'a'])).kind).toBe('unknown');
    expect(PingEngine.classify(['c'], world(['gateway', 'a', 'c'])).kind).toBe('host');
  });

  it('reports an unwired host as unreachable rather than silent', () => {
    expect(PingEngine.classify(['188.44.77.3'], world()).kind).toBe('unreachable');
  });

  it('times out on a well-formed address allocated to nothing', () => {
    expect(PingEngine.classify(['203.0.113.9'], world()).kind).toBe('silent');
  });

  it('refuses a token that is neither an address nor a known host', () => {
    expect(PingEngine.classify(['not-a-host'], world()).kind).toBe('unknown');
  });

  it('lands the loopback egg on every spelling', () => {
    for (const spelling of ['127.0.0.1', 'localhost', '::1', '127.000.000.001']) {
      const v = PingEngine.classify([spelling], world());
      expect(v.kind, spelling).toBe('special');
      if (v.kind !== 'special') continue;
      expect(v.def.eggId).toBe('ping');
      expect(v.address).toBe('127.0.0.1');
    }
  });
});

describe('transcript', () => {
  it('never prints the name of an undiscovered host anywhere in it', () => {
    const v = PingEngine.classify(['203.44.12.9'], world(['gateway', 'a']));
    const out = PingEngine.transcript(v).map((l) => l.text).join('\n');
    expect(out).not.toContain('C');
    expect(out).toContain('203.44.12.9');
  });

  it('reports full loss for a silent address and none for a live one', () => {
    const silent = PingEngine.transcript(PingEngine.classify(['203.0.113.9'], world()))
      .map((l) => l.text)
      .join('\n');
    expect(silent).toContain('100% packet loss');
    expect(silent).not.toContain('64 bytes from');

    const live = PingEngine.transcript(PingEngine.classify(['91.12.4.77'], world()))
      .map((l) => l.text)
      .join('\n');
    expect(live).toContain('0% packet loss');
    expect(live).toContain(`ttl=${TTL_START - 1}`);
  });
});

describe('a timeout is not a reply', () => {
  it('paces like one and is never marked as one', () => {
    // The shell colours by `reply`, not by `ms`. Conflating the two drew "no
    // answer" in the same bright green as "answered".
    const lines = PingEngine.transcript(PingEngine.classify(['203.0.113.9'], world()));
    const timeouts = lines.filter((l) => l.text.startsWith('Request timeout'));
    expect(timeouts).toHaveLength(PROBES);
    for (const l of timeouts) {
      expect(l.ms).toBeGreaterThan(0);
      expect(l.reply).toBeFalsy();
    }
    expect(lines.every((l) => !l.reply)).toBe(true);
  });

  it('marks a real echo reply and nothing else', () => {
    const lines = PingEngine.transcript(PingEngine.classify(['91.12.4.77'], world()));
    expect(lines.filter((l) => l.reply)).toHaveLength(PROBES);
    for (const l of lines.filter((l) => l.reply)) {
      expect(l.text).toContain('64 bytes from');
    }
  });
});

describe('pacing', () => {
  it('waits longer for a slower reply', () => {
    const gaps = PingEngine.streamGaps([
      { text: 'a', ms: 5 },
      { text: 'b', ms: 200 },
    ]);
    expect(gaps[1]!).toBeGreaterThan(gaps[0]!);
  });

  it('never outlasts the cue that is drawing it', () => {
    // When the cue ends the terminal drops back to a static render, so a
    // transcript still mid-reveal would snap to fully-printed on screen.
    const many = Array.from({ length: 40 }, () => ({ text: 'x', ms: 900 }));
    const total = PingEngine.streamGaps(many).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(STREAM_BUDGET_MS);
  });

  it('returns one wait per line', () => {
    const lines = PingEngine.transcript(PingEngine.classify(['91.12.4.77'], world()));
    expect(PingEngine.streamGaps(lines)).toHaveLength(lines.length);
  });
});
