import { describe, it, expect } from 'vitest';
import { RivalEngine, TICKS_PER_HOP, RIVAL_MIN_SECURITY } from './RivalEngine';

// Minimal line graph a — b — c — d (only id + connections are read).
const graph = [
  { id: 'a', connections: ['b'] },
  { id: 'b', connections: ['a', 'c'] },
  { id: 'c', connections: ['b', 'd'] },
  { id: 'd', connections: ['c'] },
  { id: 'island', connections: [] },
];

describe('RivalEngine.nextHopToward', () => {
  it('steps one node along the shortest path', () => {
    expect(RivalEngine.nextHopToward(graph, 'a', 'd')).toBe('b');
    expect(RivalEngine.nextHopToward(graph, 'b', 'd')).toBe('c');
    expect(RivalEngine.nextHopToward(graph, 'c', 'd')).toBe('d');
  });
  it('returns null at the target or when unreachable', () => {
    expect(RivalEngine.nextHopToward(graph, 'd', 'd')).toBeNull();
    expect(RivalEngine.nextHopToward(graph, 'a', 'island')).toBeNull();
  });
});

describe('RivalEngine.hopsBetween', () => {
  it('counts hops on the shortest path', () => {
    expect(RivalEngine.hopsBetween(graph, 'a', 'a')).toBe(0);
    expect(RivalEngine.hopsBetween(graph, 'a', 'b')).toBe(1);
    expect(RivalEngine.hopsBetween(graph, 'a', 'd')).toBe(3);
  });
  it('is Infinity when unreachable', () => {
    expect(RivalEngine.hopsBetween(graph, 'a', 'island')).toBe(Infinity);
  });
});

describe('RivalEngine.etaTicks', () => {
  it('scales with hops remaining and current progress', () => {
    expect(RivalEngine.etaTicks(1, 0)).toBe(TICKS_PER_HOP);
    expect(RivalEngine.etaTicks(2, 0)).toBe(2 * TICKS_PER_HOP);
    // Half-way into the current hop shaves half a hop off.
    expect(RivalEngine.etaTicks(1, 0.5)).toBe(Math.round(0.5 * TICKS_PER_HOP));
  });
  it('never negative; Infinity for unreachable', () => {
    expect(RivalEngine.etaTicks(0, 0.9)).toBe(0);
    expect(RivalEngine.etaTicks(Infinity, 0)).toBe(Infinity);
  });
});

describe('RivalEngine.shouldAssignRival', () => {
  it('never contests trainer-tier (below min security) contracts', () => {
    for (let i = 0; i < 20; i++) {
      expect(
        RivalEngine.shouldAssignRival({ id: `m${i}`, securityLevel: RIVAL_MIN_SECURITY - 1 }, `s${i}`),
      ).toBe(false);
    }
  });
  it('is deterministic per (mission, seed) and contests only a fraction', () => {
    const draws = Array.from({ length: 60 }, (_, i) =>
      RivalEngine.shouldAssignRival({ id: `m${i}`, securityLevel: 3 }, `m${i}`),
    );
    // Same inputs → same answer.
    expect(RivalEngine.shouldAssignRival({ id: 'm0', securityLevel: 3 }, 'm0')).toBe(draws[0]);
    const yes = draws.filter(Boolean).length;
    expect(yes).toBeGreaterThan(0);
    expect(yes).toBeLessThan(draws.length);
  });
});
