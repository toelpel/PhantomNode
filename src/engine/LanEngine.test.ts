import { describe, it, expect } from 'vitest';
import { LanEngine } from './LanEngine';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Sector } from '../types/sector';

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

describe('LanEngine.hasLan', () => {
  it('flags exactly the LAN target(s), not ordinary servers', () => {
    expect(LanEngine.hasLan(makeServer({ id: 'corp-vantage' }))).toBe(true);
    expect(LanEngine.hasLan(makeServer({ id: 'corp-kronos' }))).toBe(false);
  });
});

describe('LanEngine.graphFor', () => {
  it('is deterministic per (server, seed)', () => {
    const s = makeServer();
    expect(LanEngine.graphFor(s, 'k')).toEqual(LanEngine.graphFor(s, 'k'));
  });

  it('always has the objective reachable from entry', () => {
    const g = LanEngine.graphFor(makeServer(), 'k');
    // BFS from entry
    const seen = new Set([g.entryId]);
    const queue = [g.entryId];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const nb of LanEngine.neighbours(g, cur)) {
        if (!seen.has(nb)) {
          seen.add(nb);
          queue.push(nb);
        }
      }
    }
    expect(seen.has(g.objectiveId)).toBe(true);
  });
});

describe('LanEngine.applyAction', () => {
  const graph = LanEngine.graphFor(makeServer(), 'k');

  it('Scan reveals a breached node’s neighbours', () => {
    const s0 = LanEngine.initialState(graph);
    // entry's neighbour (gate) is hidden until scanned
    expect(s0.discovered).not.toContain('gate');
    const r = LanEngine.applyAction(s0, { verb: 'scan', nodeId: 'entry' });
    expect(r.ok).toBe(true);
    expect(r.state.discovered).toContain('gate');
    expect(r.traceCost).toBeGreaterThan(0);
  });

  it('Force breaks an adjacent, revealed, locked gate (louder than scan)', () => {
    let s = LanEngine.initialState(graph);
    s = LanEngine.applyAction(s, { verb: 'scan', nodeId: 'entry' }).state;
    const scanCost = LanEngine.applyAction(s, { verb: 'scan', nodeId: 'entry' }).traceCost;
    const r = LanEngine.applyAction(s, { verb: 'force', nodeId: 'gate' });
    expect(r.ok).toBe(true);
    expect(r.state.breached).toContain('gate');
    expect(r.traceCost).toBeGreaterThan(scanCost);
  });

  it('rejects illegal actions (force a node not adjacent to a foothold)', () => {
    const s0 = LanEngine.initialState(graph);
    // core isn't revealed or adjacent to a breached node yet
    const r = LanEngine.applyAction(s0, { verb: 'force', nodeId: 'core' });
    expect(r.ok).toBe(false);
    expect(r.traceCost).toBe(0);
  });

  it('reaching + forcing the objective marks it reached', () => {
    let s = LanEngine.initialState(graph);
    s = LanEngine.applyAction(s, { verb: 'scan', nodeId: 'entry' }).state;
    s = LanEngine.applyAction(s, { verb: 'force', nodeId: 'gate' }).state;
    s = LanEngine.applyAction(s, { verb: 'scan', nodeId: 'gate' }).state;
    expect(LanEngine.isObjectiveReached(s)).toBe(false);
    s = LanEngine.applyAction(s, { verb: 'force', nodeId: 'core' }).state;
    expect(LanEngine.isObjectiveReached(s)).toBe(true);
  });
});
