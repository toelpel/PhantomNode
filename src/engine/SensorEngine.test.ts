import { describe, it, expect } from 'vitest';
import {
  rangeForLevel,
  detailForLevel,
  readsStance,
  readsIntent,
  hopDistances,
  contacts,
  SENSOR_MAX,
} from './SensorEngine';
import type { NpcAgent, WorldServer } from '../types/network';

/** Minimal chain: gateway — a — b — c (each 1 hop further out). */
const CHAIN: WorldServer[] = (
  [
    ['gateway', ['a']],
    ['a', ['gateway', 'b']],
    ['b', ['a', 'c']],
    ['c', ['b']],
    ['island', []],
  ] as Array<[string, string[]]>
).map(([id, connections]) => ({ id, connections }) as unknown as WorldServer);

function npc(over: Partial<NpcAgent> = {}): NpcAgent {
  return {
    id: 'n1',
    handle: 'ECHO_3',
    color: '#7ec8ff',
    currentNodeId: 'a',
    targetNodeId: 'b',
    progress: 0,
    ...over,
  };
}

const rival = (over: Partial<NpcAgent> = {}) =>
  npc({ raceMissionId: 'm-1', raceTargetId: 'c', ...over });

describe('module ladder', () => {
  it('L0 still picks up the boxes wired to your own gateway', () => {
    expect(rangeForLevel(0)).toBe(1);
    expect(detailForLevel(0)).toBe('blip');
  });

  it('range grows with level and tops out at the whole map', () => {
    expect(rangeForLevel(1)).toBe(1);
    expect(rangeForLevel(2)).toBe(2);
    expect(rangeForLevel(3)).toBe(3);
    expect(rangeForLevel(SENSOR_MAX)).toBe(Infinity);
  });

  it('resolution grows with level', () => {
    expect(detailForLevel(1)).toBe('handle');
    expect(detailForLevel(2)).toBe('stance');
    expect(detailForLevel(3)).toBe('intent');
    expect(readsStance(1)).toBe(false);
    expect(readsStance(2)).toBe(true);
    expect(readsIntent(2)).toBe(false);
    expect(readsIntent(3)).toBe(true);
  });

  it('clamps junk levels instead of returning undefined', () => {
    expect(rangeForLevel(-3)).toBe(rangeForLevel(0));
    expect(rangeForLevel(99)).toBe(rangeForLevel(SENSOR_MAX));
    expect(detailForLevel(99)).toBe('intent');
  });
});

describe('hopDistances', () => {
  it('measures the chain outward from the gateway', () => {
    const d = hopDistances(CHAIN, 'gateway');
    expect(d).toMatchObject({ gateway: 0, a: 1, b: 2, c: 3 });
  });

  it('omits unreachable nodes', () => {
    expect(hopDistances(CHAIN, 'gateway').island).toBeUndefined();
  });

  it('returns nothing for an unknown origin', () => {
    expect(hopDistances(CHAIN, 'nope')).toEqual({});
  });
});

describe('contacts', () => {
  const d = hopDistances(CHAIN, 'gateway');

  it('L0 sees an agent on the adjacent node, but only as a blip', () => {
    const [c] = contacts([npc({ currentNodeId: 'a', progress: 0 })], d, 0);
    expect(c).toBeDefined();
    expect(c!.detail).toBe('blip');
    expect(c!.handle).toBeNull();
    expect(c!.stance).toBeNull();
  });

  it('L0 does not reach the far end of the chain', () => {
    expect(contacts([npc({ currentNodeId: 'c', progress: 0 })], d, 0)).toEqual(
      [],
    );
  });

  it('range opens up with level', () => {
    const far = [npc({ currentNodeId: 'c', targetNodeId: 'b', progress: 0 })];
    expect(contacts(far, d, 1)).toEqual([]);
    expect(contacts(far, d, 3)).toHaveLength(1);
  });

  it('L4 reaches anything connected, however far', () => {
    const far = [npc({ currentNodeId: 'c', targetNodeId: 'b', progress: 0 })];
    expect(contacts(far, d, SENSOR_MAX)).toHaveLength(1);
  });

  it('never reports an unreachable node, even at max level', () => {
    const off = [npc({ currentNodeId: 'island', targetNodeId: 'island' })];
    expect(contacts(off, d, SENSOR_MAX)).toEqual([]);
  });

  it('an agent out on the wire registers via the nearer end', () => {
    const mid = [npc({ currentNodeId: 'a', targetNodeId: 'b', progress: 0.5 })];
    // Nearer end is `a` at 1 hop, so a 1-hop module still catches it.
    expect(contacts(mid, d, 1)).toHaveLength(1);
  });

  it('resolves the handle only from L1', () => {
    expect(contacts([npc()], d, 0)[0]!.handle).toBeNull();
    expect(contacts([npc()], d, 1)[0]!.handle).toBe('ECHO_3');
  });

  it('resolves stance only from L2 — the cover-traffic gate', () => {
    expect(contacts([npc()], d, 1)[0]!.stance).toBeNull();
    expect(contacts([npc()], d, 2)[0]!.stance).toBe('drifting');
    expect(contacts([rival()], d, 2)[0]!.stance).toBe('racing');
  });

  it('resolves what a rival is racing for only at L3', () => {
    expect(contacts([rival()], d, 2)[0]!.raceTargetId).toBeNull();
    expect(contacts([rival()], d, 3)[0]!.raceTargetId).toBe('c');
  });

  it('never invents intent for a neutral operator', () => {
    expect(contacts([npc()], d, SENSOR_MAX)[0]!.raceTargetId).toBeNull();
  });
});
