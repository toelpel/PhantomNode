import { describe, it, expect } from 'vitest';
import { LanEngine } from './LanEngine';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Sector } from '../types/sector';
import type { LanGraph, LanState } from '../types/lan';

function makeServer(over: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 'corp-vantage',
    name: 'Vantage',
    ip: '10.1.1.1',
    type: 'corporate',
    sector: 'core' as Sector,
    securityLevel: 4 as SecurityLevel,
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

/** Hand-built graph so applyAction tests don't depend on procgen output. */
function fixedGraph(): LanGraph {
  return {
    nodes: [
      { id: 'entry', kind: 'entry', lock: 'none' },
      { id: 'g1', kind: 'gate', lock: 'force' },
      { id: 'g2', kind: 'gate', lock: 'spoof' },
      { id: 'core', kind: 'objective', lock: 'force' },
      { id: 'trap', kind: 'decoy', lock: 'force', honeypot: true },
    ],
    edges: [
      ['entry', 'g1'],
      ['g1', 'g2'],
      ['g2', 'core'],
      ['entry', 'trap'],
    ],
    entryId: 'entry',
    objectiveId: 'core',
  };
}

const fresh = (): LanState => LanEngine.initialState(fixedGraph());
const apply = (
  s: LanState,
  verb: 'scan' | 'probe' | 'force' | 'spoof',
  nodeId: string,
) => LanEngine.applyAction(s, { verb, nodeId });

function reachable(g: LanGraph, from: string, to: string): boolean {
  const seen = new Set([from]);
  const q = [from];
  while (q.length) {
    for (const nb of LanEngine.neighbours(g, q.shift()!)) {
      if (!seen.has(nb)) { seen.add(nb); q.push(nb); }
    }
  }
  return seen.has(to);
}

describe('LanEngine.hardenOne (sentinel LOCK HARDEN)', () => {
  it('upgrades exactly one un-breached lock, escalating none→spoof→force', () => {
    const g: LanGraph = {
      nodes: [
        { id: 'entry', kind: 'entry', lock: 'none' },
        { id: 'g1', kind: 'gate', lock: 'none' },
      ],
      edges: [['entry', 'g1']],
      entryId: 'entry',
      objectiveId: 'g1',
    };
    const state = LanEngine.initialState(g); // only entry breached
    const hardened = LanEngine.hardenOne(g, state);
    expect(hardened.nodes.find((n) => n.id === 'g1')!.lock).toBe('spoof');
    // Entry is never touched.
    expect(hardened.nodes.find((n) => n.id === 'entry')!.lock).toBe('none');
  });

  it('turns a force-lock into a honeypot when it can harden no further', () => {
    const g = fixedGraph(); // g1 is a force lock, un-breached
    const hardened = LanEngine.hardenOne(g, fresh());
    // g1 is the first eligible un-probed, un-breached node → force → honeypot.
    const g1 = hardened.nodes.find((n) => n.id === 'g1')!;
    expect(g1.lock).toBe('force');
    expect(g1.honeypot).toBe(true);
  });

  it('is a no-op when every node is already breached', () => {
    const g = fixedGraph();
    const allBreached: LanState = {
      ...fresh(),
      breached: g.nodes.map((n) => n.id),
    };
    expect(LanEngine.hardenOne(g, allBreached)).toEqual(g);
  });
});

describe('LanEngine.hasLan', () => {
  it('opens into a LAN by archetype, not by security level', () => {
    // Maze (corporate / mesh / iot) opens into a LAN — even at low security.
    expect(LanEngine.hasLan(makeServer({ type: 'corporate', securityLevel: 1 }))).toBe(true);
    expect(LanEngine.hasLan(makeServer({ type: 'mesh', securityLevel: 2 }))).toBe(true);
    expect(LanEngine.hasLan(makeServer({ type: 'iot', securityLevel: 1 }))).toBe(true);
    // Fortress (bank / government) does not — even at max security.
    expect(LanEngine.hasLan(makeServer({ type: 'bank', securityLevel: 5 }))).toBe(false);
    expect(LanEngine.hasLan(makeServer({ type: 'government', securityLevel: 5 }))).toBe(false);
  });

  it('respects an explicit archetype override', () => {
    expect(LanEngine.hasLan(makeServer({ type: 'bank', archetype: 'maze' }))).toBe(true);
    expect(LanEngine.hasLan(makeServer({ type: 'corporate', archetype: 'fortress' }))).toBe(false);
  });
});

describe('LanEngine.graphFor (procgen)', () => {
  it('is deterministic per (server, seed) and differs across servers', () => {
    const a = LanEngine.graphFor(makeServer({ id: 'a' }), 'k');
    expect(a).toEqual(LanEngine.graphFor(makeServer({ id: 'a' }), 'k'));
    const b = LanEngine.graphFor(makeServer({ id: 'b' }), 'k');
    expect(a.nodes.map((n) => n.id + n.lock)).not.toEqual(
      b.nodes.map((n) => n.id + n.lock),
    );
  });

  it('always keeps the objective reachable from entry, at every difficulty', () => {
    for (const sec of [1, 2, 3, 4, 5] as SecurityLevel[]) {
      const g = LanEngine.graphFor(makeServer({ securityLevel: sec }), 's');
      expect(reachable(g, g.entryId, g.objectiveId)).toBe(true);
    }
  });

  it('scales node count + locks with security', () => {
    const low = LanEngine.graphFor(makeServer({ id: 'x', securityLevel: 1 }), 's');
    const high = LanEngine.graphFor(makeServer({ id: 'x', securityLevel: 5 }), 's');
    expect(high.nodes.length).toBeGreaterThan(low.nodes.length);
    const locks = (g: LanGraph) => g.nodes.filter((n) => n.lock !== 'none').length;
    expect(locks(high)).toBeGreaterThan(locks(low));
  });

  it('has dead-end branches, not just a straight line', () => {
    const g = LanEngine.graphFor(makeServer({ securityLevel: 5 }), 's');
    expect(g.nodes.some((n) => n.kind === 'decoy')).toBe(true);
  });
});

describe('LanEngine tool scaling', () => {
  it('a better LAN suite makes verbs cheaper; no tool is the most expensive', () => {
    const none = LanEngine.verbCost('force');
    const v1 = LanEngine.verbCost('force', 1);
    const v5 = LanEngine.verbCost('force', 5);
    expect(none).toBeGreaterThan(v1);
    expect(v5).toBeLessThan(v1);
  });

  it('force stays louder than spoof at any tool version', () => {
    for (const v of [undefined, 1, 3, 5]) {
      expect(LanEngine.verbCost('force', v)).toBeGreaterThan(
        LanEngine.verbCost('spoof', v),
      );
    }
  });

  it('applyAction charges the tool-scaled cost', () => {
    const s = apply(fresh(), 'scan', 'entry').state;
    const cheap = LanEngine.applyAction(s, { verb: 'force', nodeId: 'g1' }, { toolVersion: 5 });
    const dear = LanEngine.applyAction(s, { verb: 'force', nodeId: 'g1' }, { toolVersion: 1 });
    expect(cheap.traceCost).toBeLessThan(dear.traceCost);
  });

  it('mastery makes verbs quieter but never zero (help, not skip)', () => {
    expect(LanEngine.masteryFactor(0)).toBe(1);
    expect(LanEngine.masteryFactor(100)).toBeCloseTo(0.8, 5);
    const none = LanEngine.verbCost('force', 2, 0);
    const skilled = LanEngine.verbCost('force', 2, 100);
    expect(skilled).toBeLessThan(none);
    expect(skilled).toBeGreaterThan(0);
  });
});

describe('LanEngine.applyAction (fixed graph)', () => {
  it('Scan reveals neighbours; Probe identifies a node', () => {
    let s = apply(fresh(), 'scan', 'entry').state;
    expect(s.discovered).toEqual(expect.arrayContaining(['g1', 'trap']));
    s = apply(s, 'probe', 'g1').state;
    expect(s.probed).toContain('g1');
  });

  it('Spoof opens a spoof-lock quieter than Force opens a force-lock', () => {
    let s = apply(fresh(), 'scan', 'entry').state;
    const forced = apply(s, 'force', 'g1');
    s = forced.state;
    s = apply(s, 'scan', 'g1').state;
    const spoofed = apply(s, 'spoof', 'g2');
    expect(spoofed.state.breached).toContain('g2');
    expect(spoofed.traceCost).toBeLessThan(forced.traceCost);
  });

  it('wrong verb / honeypot spikes and never breaches', () => {
    const s = apply(fresh(), 'scan', 'entry').state;
    expect(apply(s, 'spoof', 'g1').spiked).toBe(true); // g1 is force-lock
    expect(apply(s, 'force', 'trap').spiked).toBe(true); // honeypot
  });

  it('rejects attempts on non-adjacent nodes and reaches the objective in order', () => {
    let s = fresh();
    expect(apply(s, 'force', 'core').ok).toBe(false);
    s = apply(s, 'scan', 'entry').state;
    s = apply(s, 'force', 'g1').state;
    s = apply(s, 'scan', 'g1').state;
    s = apply(s, 'spoof', 'g2').state;
    s = apply(s, 'scan', 'g2').state;
    s = apply(s, 'force', 'core').state;
    expect(LanEngine.isObjectiveReached(s)).toBe(true);
  });
});
