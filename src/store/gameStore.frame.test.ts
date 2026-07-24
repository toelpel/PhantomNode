import { beforeEach, describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import { useNetworkStore } from './networkStore';
import { getPopulation } from '../engine/IdentityEngine';
import { decoyIpFor } from '../engine/MissionEngine';
import type { Mission } from '../types/game';
import type { WorldServer, LogEntry } from '../types/network';

/**
 * The frame_user flagship is a two-key mission: a planted conviction on the
 * innocent AND a falsified log pinning them on the crime host. Neither alone
 * completes it; both, validated against live world state, do — wrong decoy fails.
 */

const crimeHost = (id: string): WorldServer => ({
  id, name: id, ip: '9.9.9.9', type: 'corporate', sector: 'core', securityLevel: 3,
  proxies: 1, passwordStrength: 1, x: 0, y: 0, owner: 'o', connections: [],
  hacked: true, owned: false,
  logs: [
    { id: 'p1', timestamp: 0, sourceIp: 'me', action: 'root shell', deleted: false, player: true } as LogEntry,
  ],
});

function setupFrame() {
  const innocent = getPopulation().query('convictions = None ; status ! deceased')[0]!;
  const decoy = decoyIpFor(innocent.id);
  useNetworkStore.setState((s) => ({
    servers: [...s.servers.filter((x) => x.id !== 'crime-x'), crimeHost('crime-x')],
  }));
  const m: Mission = {
    id: 'm-frame', title: 'frame', employer: 'Anonymous Broker', description: 'd',
    targetServerId: 'crime-x', type: 'frame_user', reward: 8000, reputationGain: 20,
    securityLevel: 3, deadline: null, completed: false, failed: false, accepted: true,
    faction: 'independent',
    frameTarget: { identityId: innocent.id, subjectName: innocent.name, crimeServerId: 'crime-x', charge: 'Wire fraud', decoyIp: decoy },
  };
  useGameStore.setState((s) => ({ missions: [...s.missions, m] }));
  return { innocent, decoy };
}

const done = () => useGameStore.getState().missions.find((m) => m.id === 'm-frame')!.completed;

describe('gameStore — frame_user two-key completion', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('the conviction key alone does not complete it', () => {
    setupFrame();
    useGameStore.getState().plantFrameConviction('m-frame');
    expect(done()).toBe(false);
  });

  it('the falsified-log key alone does not complete it', () => {
    const { decoy } = setupFrame();
    useNetworkStore.getState().overwriteServerLogs('crime-x', decoy);
    expect(useGameStore.getState().tryCompleteFrame('m-frame')).toBe(false);
    expect(done()).toBe(false);
  });

  it('both keys — conviction + log pinning the innocent — complete it', () => {
    const { decoy } = setupFrame();
    useGameStore.getState().plantFrameConviction('m-frame'); // key 1
    useNetworkStore.getState().overwriteServerLogs('crime-x', decoy); // key 2
    expect(useGameStore.getState().tryCompleteFrame('m-frame')).toBe(true);
    expect(done()).toBe(true);
  });

  it('pinning the WRONG party (wrong decoy) does not complete it', () => {
    setupFrame();
    useGameStore.getState().plantFrameConviction('m-frame');
    useNetworkStore.getState().overwriteServerLogs('crime-x', '1.1.1.1'); // wrong
    expect(useGameStore.getState().tryCompleteFrame('m-frame')).toBe(false);
    expect(done()).toBe(false);
  });

  it('frameDecoyFor resolves the innocent decoy for the crime host', () => {
    const { decoy } = setupFrame();
    expect(useGameStore.getState().frameDecoyFor('crime-x')).toBe(decoy);
    expect(useGameStore.getState().frameDecoyFor('other')).toBeNull();
  });
});
