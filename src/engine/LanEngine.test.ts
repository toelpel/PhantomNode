import { describe, it, expect } from 'vitest';
import { LanEngine } from './LanEngine';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Sector } from '../types/sector';
import type { LanState } from '../types/lan';

function makeServer(over: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 'corp-vantage',
    name: 'Vantage',
    ip: '10.1.1.1',
    type: 'corporate',
    sector: 'core' as Sector,
    securityLevel: 3 as SecurityLevel,
    proxies: 1,
    passwordStrength: 1,
    logs: [],
    x: 0,
    y: 0,
    owner: 'Vantage Systems',
    connections: [],
    hacked: false,
    owned: false,
    ...over,
  };
}

const graph = LanEngine.graphFor(makeServer(), 'k');
const fresh = (): LanState => LanEngine.initialState(graph);
const apply = (s: LanState, verb: 'scan' | 'probe' | 'force' | 'spoof', nodeId: string) =>
  LanEngine.applyAction(s, { verb, nodeId });

describe('LanEngine.hasLan', () => {
  it('flags exactly the LAN target(s)', () => {
    expect(LanEngine.hasLan(makeServer({ id: 'corp-vantage' }))).toBe(true);
    expect(LanEngine.hasLan(makeServer({ id: 'corp-kronos' }))).toBe(false);
  });
});

describe('LanEngine.graphFor', () => {
  it('is deterministic and keeps the objective reachable from entry', () => {
    expect(LanEngine.graphFor(makeServer(), 'k')).toEqual(
      LanEngine.graphFor(makeServer(), 'k'),
    );
    const seen = new Set([graph.entryId]);
    const q = [graph.entryId];
    while (q.length) {
      for (const nb of LanEngine.neighbours(graph, q.shift()!)) {
        if (!seen.has(nb)) { seen.add(nb); q.push(nb); }
      }
    }
    expect(seen.has(graph.objectiveId)).toBe(true);
  });
});

describe('LanEngine — Scan + Probe', () => {
  it('Scan reveals a breached node’s neighbours', () => {
    const r = apply(fresh(), 'scan', 'entry');
    expect(r.ok).toBe(true);
    expect(r.state.discovered).toEqual(expect.arrayContaining(['g1', 'trap']));
  });

  it('Probe identifies a revealed node (cheaper than acting)', () => {
    let s = apply(fresh(), 'scan', 'entry').state;
    expect(s.probed).not.toContain('g1');
    const r = apply(s, 'probe', 'g1');
    expect(r.ok).toBe(true);
    expect(r.state.probed).toContain('g1');
  });
});

describe('LanEngine — Force / Spoof / honeypot', () => {
  it('Force opens a force-lock; Spoof opens a spoof-lock', () => {
    let s = apply(fresh(), 'scan', 'entry').state;
    const forced = apply(s, 'force', 'g1');
    expect(forced.ok).toBe(true);
    expect(forced.spiked).toBeFalsy();
    expect(forced.state.breached).toContain('g1');

    s = forced.state;
    s = apply(s, 'scan', 'g1').state; // reveal g2
    const spoofed = apply(s, 'spoof', 'g2');
    expect(spoofed.state.breached).toContain('g2');
    // Spoof is quieter than Force.
    expect(spoofed.traceCost).toBeLessThan(forced.traceCost);
  });

  it('wrong verb spikes the trace and does not breach', () => {
    const s = apply(fresh(), 'scan', 'entry').state;
    const r = apply(s, 'spoof', 'g1'); // g1 is a force-lock
    expect(r.spiked).toBe(true);
    expect(r.state.breached).not.toContain('g1');
    expect(r.traceCost).toBeGreaterThan(0);
  });

  it('Forcing a honeypot spikes and never breaches', () => {
    const s = apply(fresh(), 'scan', 'entry').state;
    const r = apply(s, 'force', 'trap');
    expect(r.spiked).toBe(true);
    expect(r.state.breached).not.toContain('trap');
  });

  it('rejects an attempt on a node not adjacent to a foothold', () => {
    const r = apply(fresh(), 'force', 'core');
    expect(r.ok).toBe(false);
    expect(r.traceCost).toBe(0);
  });

  it('reaching + opening the objective marks it reached', () => {
    let s = fresh();
    s = apply(s, 'scan', 'entry').state;
    s = apply(s, 'force', 'g1').state;
    s = apply(s, 'scan', 'g1').state;
    s = apply(s, 'spoof', 'g2').state;
    s = apply(s, 'scan', 'g2').state;
    expect(LanEngine.isObjectiveReached(s)).toBe(false);
    s = apply(s, 'force', 'core').state;
    expect(LanEngine.isObjectiveReached(s)).toBe(true);
  });
});
