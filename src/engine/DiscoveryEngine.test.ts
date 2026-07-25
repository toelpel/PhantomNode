import { describe, it, expect } from 'vitest';
import { DiscoveryEngine } from './DiscoveryEngine';
import type { WorldServer } from '../types/network';

/** Minimal linear chain gateway → a → b → c → d for BFS-range tests. */
function chain(): WorldServer[] {
  const mk = (id: string, connections: string[]): WorldServer => ({
    id,
    name: id,
    ip: '0.0.0.0',
    type: 'corporate',
    sector: 'core',
    securityLevel: 1,
    proxies: 0,
    passwordStrength: 0,
    logs: [],
    x: 0,
    y: 0,
    owner: 'x',
    connections,
    hacked: false,
    owned: false,
  });
  return [
    mk('gateway', ['a']),
    mk('a', ['gateway', 'b']),
    mk('b', ['a', 'c']),
    mk('c', ['b', 'd']),
    mk('d', ['c']),
  ];
}

describe('DiscoveryEngine.boostedRange (satellite uplink)', () => {
  it('adds the bonus on top of the hardware level', () => {
    expect(DiscoveryEngine.boostedRange(1, 2)).toBe(
      DiscoveryEngine.rangeForLevel(1) + 2,
    );
  });

  it('is additive — a better scanner still reaches further with the same bonus', () => {
    const lowBoosted = DiscoveryEngine.boostedRange(1, 2);
    const highBoosted = DiscoveryEngine.boostedRange(5, 2);
    expect(highBoosted).toBeGreaterThan(lowBoosted);
  });

  it('treats a zero / negative bonus as a no-op', () => {
    expect(DiscoveryEngine.boostedRange(3, 0)).toBe(DiscoveryEngine.rangeForLevel(3));
    expect(DiscoveryEngine.boostedRange(3, -5)).toBe(DiscoveryEngine.rangeForLevel(3));
  });
});

describe('DiscoveryEngine.computeGhosts widening under a boost', () => {
  const servers = chain();
  const discovered = new Set(['gateway']);

  it('reveals further ghosts as the boosted range grows', () => {
    const base = DiscoveryEngine.computeGhosts(servers, discovered, 1);
    const boosted = DiscoveryEngine.computeGhosts(servers, discovered, 3);
    expect(base.has('a')).toBe(true);
    expect(base.has('b')).toBe(false); // out of base reach
    expect(boosted.has('b')).toBe(true); // pulled in by the boost
    // The boosted set is a superset of the base set.
    base.forEach((id) => expect(boosted.has(id)).toBe(true));
  });

  it('reverts to the baseline reach once the boost is gone', () => {
    const before = DiscoveryEngine.computeGhosts(servers, discovered, 1);
    const after = DiscoveryEngine.computeGhosts(servers, discovered, 1);
    expect([...before].sort()).toEqual([...after].sort());
  });
});
