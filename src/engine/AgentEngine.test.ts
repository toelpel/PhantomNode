import { describe, it, expect } from 'vitest';
import {
  stanceOf,
  contactNodeId,
  nodeIdsByStance,
  agentsAt,
  coveredHops,
  tippedHops,
  coverMultiplier,
  CONTACT_BAND,
  COVER_PER_HOP,
  COVER_FLOOR,
  TIPOFF_PER_HOP,
} from './AgentEngine';
import type { NpcAgent } from '../types/network';

function npc(over: Partial<NpcAgent> = {}): NpcAgent {
  return {
    id: 'npc-1',
    handle: 'ECHO_3',
    color: '#7ec8ff',
    currentNodeId: 'a',
    targetNodeId: 'b',
    progress: 0,
    ...over,
  };
}

const rival = (over: Partial<NpcAgent> = {}) =>
  npc({ raceMissionId: 'm-1', raceTargetId: 'z', ...over });

describe('stance', () => {
  it('reads racing from the contract it is chasing', () => {
    expect(stanceOf(npc())).toBe('drifting');
    expect(stanceOf(rival())).toBe('racing');
  });
});

describe('contactNodeId', () => {
  it('is the origin node just after departure', () => {
    expect(contactNodeId(npc({ progress: 0 }))).toBe('a');
    expect(contactNodeId(npc({ progress: CONTACT_BAND }))).toBe('a');
  });

  it('is the destination node just before arrival', () => {
    expect(contactNodeId(npc({ progress: 1 }))).toBe('b');
    expect(contactNodeId(npc({ progress: 1 - CONTACT_BAND }))).toBe('b');
  });

  it('is null out on the wire — cover has to be somewhere', () => {
    expect(contactNodeId(npc({ progress: 0.5 }))).toBeNull();
  });
});

describe('who is standing where', () => {
  const crowd = [
    npc({ id: 'n1', currentNodeId: 'a', progress: 0.1 }),
    npc({ id: 'n2', currentNodeId: 'c', targetNodeId: 'd', progress: 0.5 }),
    rival({ id: 'n3', currentNodeId: 'e', progress: 0.05 }),
  ];

  it('buckets contacts by stance', () => {
    expect(nodeIdsByStance(crowd, 'drifting')).toEqual(new Set(['a']));
    expect(nodeIdsByStance(crowd, 'racing')).toEqual(new Set(['e']));
  });

  it('lists the agents at a node', () => {
    expect(agentsAt(crowd, 'a').map((n) => n.id)).toEqual(['n1']);
    expect(agentsAt(crowd, 'c')).toEqual([]);
  });
});

describe('cover and tip-off on a route', () => {
  const route = ['gateway', 'a', 'b'];

  it('a neutral operator parked on a hop covers it', () => {
    const npcs = [npc({ currentNodeId: 'a', progress: 0 })];
    expect(coveredHops(route, npcs)).toEqual(['a']);
    expect(coverMultiplier(route, npcs)).toBeCloseTo(1 - COVER_PER_HOP, 6);
  });

  it('never covers the gateway — it is yours, there is nothing to hide', () => {
    const npcs = [npc({ currentNodeId: 'gateway', progress: 0 })];
    expect(coveredHops(route, npcs)).toEqual([]);
    expect(coverMultiplier(route, npcs)).toBe(1);
  });

  it('ignores agents that are out on the wire', () => {
    const npcs = [npc({ currentNodeId: 'a', progress: 0.5 })];
    expect(coveredHops(route, npcs)).toEqual([]);
  });

  it('ignores agents parked on nodes you are not routing through', () => {
    const npcs = [npc({ currentNodeId: 'q', progress: 0 })];
    expect(coveredHops(route, npcs)).toEqual([]);
  });

  it('a rival on a hop costs you instead', () => {
    const npcs = [rival({ currentNodeId: 'b', progress: 0 })];
    expect(tippedHops(route, npcs)).toEqual(['b']);
    expect(coverMultiplier(route, npcs)).toBeCloseTo(1 + TIPOFF_PER_HOP, 6);
  });

  it('a rival on the same node cancels the cover — you cannot hide inside a hunter', () => {
    const npcs = [
      npc({ id: 'n1', currentNodeId: 'a', progress: 0 }),
      rival({ id: 'n2', currentNodeId: 'a', progress: 0 }),
    ];
    expect(coveredHops(route, npcs)).toEqual([]);
    expect(tippedHops(route, npcs)).toEqual(['a']);
  });

  it('stacks cover across hops but floors the discount', () => {
    const many = ['gateway', 'a', 'b', 'c', 'd', 'e'];
    const npcs = ['a', 'b', 'c', 'd', 'e'].map((id, i) =>
      npc({ id: `n${i}`, currentNodeId: id, progress: 0 }),
    );
    expect(coveredHops(many, npcs)).toEqual(['a', 'b', 'c', 'd', 'e']);
    // 5 × 8% would be 0.60; the floor keeps cover from trivialising a run.
    expect(coverMultiplier(many, npcs)).toBe(COVER_FLOOR);
  });

  it('cover and tip-off net out against each other', () => {
    const npcs = [
      npc({ id: 'n1', currentNodeId: 'a', progress: 0 }),
      rival({ id: 'n2', currentNodeId: 'b', progress: 0 }),
    ];
    expect(coverMultiplier(route, npcs)).toBeCloseTo(
      1 - COVER_PER_HOP + TIPOFF_PER_HOP,
      6,
    );
  });

  it('is exactly 1 on an empty wire', () => {
    expect(coverMultiplier(route, [])).toBe(1);
  });
});
