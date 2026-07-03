import { beforeEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';
import type { NpcAgent } from '../types/network';

// darknet-void connects directly to corp-helix (1 hop) in the world graph.
const START = 'darknet-void';
const TARGET = 'corp-helix';

const npc = (over: Partial<NpcAgent> = {}): NpcAgent => ({
  id: 'npc-0',
  handle: 'RIVAL',
  color: '#fff',
  currentNodeId: START,
  targetNodeId: START,
  progress: 0,
  ...over,
});

/** Advance the npc clock until the contract is scooped, or give up. */
function tickUntilScooped(missionId: string, maxRounds = 30): boolean {
  const net = useNetworkStore.getState();
  for (let i = 1; i <= maxRounds; i++) {
    net.tickNpcs(i * 8);
    if (net.consumeScoopedMission() === missionId) return true;
  }
  return false;
}

describe('networkStore rival race (C1)', () => {
  beforeEach(() => {
    useNetworkStore.setState({ npcAgents: [npc()], scoopedMissionId: null, session: null });
  });

  it('assignRival puts a free NPC on the contract with a finite ETA', () => {
    const eta = useNetworkStore.getState().assignRival('m-x', TARGET);
    expect(eta).not.toBeNull();
    expect(Number.isFinite(eta!)).toBe(true);
    const [n] = useNetworkStore.getState().npcAgents;
    expect(n!.raceMissionId).toBe('m-x');
    expect(n!.raceTargetId).toBe(TARGET);
    expect(n!.targetNodeId).toBe(TARGET); // 1 hop → next hop is the target
  });

  it('returns null when no NPC is free', () => {
    useNetworkStore.setState({
      npcAgents: [npc({ raceMissionId: 'other', raceTargetId: 'gov-fsb' })],
    });
    expect(useNetworkStore.getState().assignRival('m-x', TARGET)).toBeNull();
  });

  it('scoops the contract when the rival reaches the target', () => {
    useNetworkStore.getState().assignRival('m-x', TARGET);
    expect(tickUntilScooped('m-x')).toBe(true);
    // Rival is freed after scooping (no longer racing).
    expect(useNetworkStore.getState().npcAgents[0]!.raceTargetId).toBeUndefined();
  });

  it('cancelRivalFor stands the rival down — no scoop after claiming', () => {
    useNetworkStore.getState().assignRival('m-x', TARGET);
    useNetworkStore.getState().cancelRivalFor(TARGET);
    expect(useNetworkStore.getState().npcAgents[0]!.raceTargetId).toBeUndefined();
    expect(tickUntilScooped('m-x')).toBe(false);
  });

  it('rivalEtaFor tracks a live rival and is null otherwise', () => {
    expect(useNetworkStore.getState().rivalEtaFor('m-x')).toBeNull();
    useNetworkStore.getState().assignRival('m-x', TARGET);
    const eta = useNetworkStore.getState().rivalEtaFor('m-x');
    expect(eta).not.toBeNull();
    expect(eta!).toBeGreaterThanOrEqual(0);
  });
});

describe('networkStore.hardenServer cap (C3 harden-on-age)', () => {
  it('tightening an aged host never pushes security past the max', () => {
    // The dawdle tax hardens a rotated host; hardening is capped so repeated
    // aging can't runaway.
    const id = 'bank-archipelago'; // already max security (5) in the world
    for (let i = 0; i < 5; i++) useNetworkStore.getState().hardenServer(id);
    const sv = useNetworkStore.getState().servers.find((s) => s.id === id)!;
    expect(sv.securityLevel).toBeLessThanOrEqual(5);
    expect(sv.proxies).toBeLessThanOrEqual(5);
    expect(sv.passwordStrength).toBeLessThanOrEqual(5);
  });
});
