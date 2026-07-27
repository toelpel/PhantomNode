import { beforeEach, describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import { useNetworkStore } from './networkStore';
import { usePlayerStore } from './playerStore';
import { BountyEngine } from '../engine/BountyEngine';
import type { LogEntry, WorldServer } from '../types/network';

/**
 * The bounty lifecycle at the store level: a noticed footprint posts a contract
 * about the player, exactly once, and no path can accept it.
 */

const ROUTE = ['gateway', 'isp-a', 'corp-b'];

const playerLog = (id: string, over: Partial<LogEntry> = {}): LogEntry => ({
  id,
  timestamp: 0,
  sourceIp: 'x',
  action: 'root shell',
  deleted: false,
  player: true,
  severity: 0.7,
  route: ROUTE,
  noticeAtTick: 10,
  ...over,
});

const host = (id: string, logs: LogEntry[]): WorldServer => ({
  id,
  name: `HOST ${id}`,
  ip: '10.0.0.9',
  type: 'corporate',
  sector: 'core',
  securityLevel: 3,
  proxies: 1,
  passwordStrength: 1,
  x: 0,
  y: 0,
  owner: 'ACME',
  connections: [],
  hacked: true,
  owned: false,
  logs,
});

const bounties = () => useGameStore.getState().missions.filter((m) => m.bounty);

function seedNoticeDue(logs: LogEntry[] = [playerLog('fp-1')]) {
  useNetworkStore.setState({ tracers: [], servers: [host('corp-b', logs)] });
}

describe('gameStore.postBounty', () => {
  beforeEach(() => {
    useGameStore.setState({ missions: [] });
  });

  it('posts a contract about the player', () => {
    const ok = useGameStore.getState().postBounty({
      logId: 'fp-1',
      reportedById: 'corp-b',
      reportedByName: 'HOST corp-b',
      employer: 'ACME',
      severity: 0.7,
      securityLevel: 3,
    });
    expect(ok).toBe(true);
    expect(bounties()).toHaveLength(1);
    expect(bounties()[0]!.bounty!.reportedById).toBe('corp-b');
  });

  it('is idempotent per footprint — a noisy night cannot dogpile', () => {
    const args = {
      logId: 'fp-1',
      reportedById: 'corp-b',
      reportedByName: 'HOST corp-b',
      employer: 'ACME',
      severity: 0.7,
      securityLevel: 3,
    };
    expect(useGameStore.getState().postBounty(args)).toBe(true);
    expect(useGameStore.getState().postBounty(args)).toBe(false);
    expect(useGameStore.getState().postBounty(args)).toBe(false);
    expect(bounties()).toHaveLength(1);
  });

  it('posts separately for separate footprints', () => {
    const base = {
      reportedById: 'corp-b',
      reportedByName: 'HOST corp-b',
      employer: 'ACME',
      severity: 0.5,
      securityLevel: 3,
    };
    useGameStore.getState().postBounty({ ...base, logId: 'a' });
    useGameStore.getState().postBounty({ ...base, logId: 'b' });
    expect(bounties()).toHaveLength(2);
  });
});

describe('gameStore — a bounty can never be accepted', () => {
  beforeEach(() => {
    useGameStore.setState({ missions: [], activeMission: null });
    useGameStore.getState().postBounty({
      logId: 'fp-1',
      reportedById: 'corp-b',
      reportedByName: 'HOST corp-b',
      employer: 'ACME',
      severity: 0.7,
      securityLevel: 3,
    });
  });

  it('acceptMission refuses it', () => {
    const id = BountyEngine.idFor('fp-1');
    useGameStore.getState().acceptMission(id);
    expect(useGameStore.getState().activeMission).toBeNull();
    expect(useGameStore.getState().missions.find((m) => m.id === id)!.accepted).toBe(
      false,
    );
  });

  it('stays refused however many times it is tried', () => {
    const id = BountyEngine.idFor('fp-1');
    for (let i = 0; i < 5; i += 1) useGameStore.getState().acceptMission(id);
    expect(useGameStore.getState().activeMission).toBeNull();
  });
});

describe('networkStore.tickLogNotices → a bounty is posted', () => {
  beforeEach(() => {
    useGameStore.setState({ missions: [] });
    usePlayerStore.getState().resetAll();
  });

  it('a noticed footprint posts a contract naming the host that caught it', () => {
    seedNoticeDue();
    useNetworkStore.getState().tickLogNotices(10);
    const list = bounties();
    expect(list).toHaveLength(1);
    expect(list[0]!.bounty!.evidenceLogId).toBe('fp-1');
    expect(list[0]!.title).toContain('corp-b');
  });

  it('posts at the ordinary notice threshold — no heat gate', () => {
    // Deliberately different from the elite tracer, which needs high heat. The
    // bounty is the visible layer in front of that one.
    usePlayerStore.setState({ heat: 0 });
    seedNoticeDue();
    useNetworkStore.getState().tickLogNotices(10);
    expect(bounties()).toHaveLength(1);
    expect(useNetworkStore.getState().tracers).toHaveLength(0);
  });

  it('ticking again does not post a second contract for the same footprint', () => {
    seedNoticeDue();
    useNetworkStore.getState().tickLogNotices(10);
    useNetworkStore.getState().tickLogNotices(11);
    useNetworkStore.getState().tickLogNotices(50);
    expect(bounties()).toHaveLength(1);
  });

  it('posts nothing before the notice is due', () => {
    seedNoticeDue();
    useNetworkStore.getState().tickLogNotices(5);
    expect(bounties()).toHaveLength(0);
  });

  it('posts nothing for a footprint already scrubbed', () => {
    seedNoticeDue([playerLog('fp-1', { deleted: true })]);
    useNetworkStore.getState().tickLogNotices(10);
    expect(bounties()).toHaveLength(0);
  });

  it('still applies the routine consequence — heat and hardening are unchanged', () => {
    seedNoticeDue();
    const before = usePlayerStore.getState().heat;
    useNetworkStore.getState().tickLogNotices(10);
    expect(usePlayerStore.getState().heat).toBeGreaterThan(before);
    expect(useNetworkStore.getState().servers[0]!.securityLevel).toBeGreaterThan(3);
  });
});
