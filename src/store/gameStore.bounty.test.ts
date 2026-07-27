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

describe('gameStore.tickBounties — somebody takes it', () => {
  const post = () => {
    useGameStore.getState().postBounty({
      logId: 'fp-1',
      reportedById: 'corp-b',
      reportedByName: 'HOST corp-b',
      employer: 'ACME',
      severity: 0.7,
      securityLevel: 3,
    });
    return useGameStore.getState().missions.find((m) => m.bounty)!;
  };

  beforeEach(() => {
    useGameStore.setState({ missions: [] });
    usePlayerStore.getState().resetAll();
    useNetworkStore.setState({ tracers: [], servers: [host('corp-b', [playerLog('fp-1')])] });
  });

  it('leaves it alone before the window closes', () => {
    const m = post();
    useGameStore.getState().tickBounties(m.bounty!.pickupAtTick - 1);
    expect(bounties()[0]!.bounty!.takenBy).toBeUndefined();
    expect(useNetworkStore.getState().tracers).toHaveLength(0);
  });

  it('names an operator once the window closes', () => {
    const m = post();
    useGameStore.getState().tickBounties(m.bounty!.pickupAtTick);
    const taken = bounties()[0]!.bounty!.takenBy;
    expect(taken).toBeTruthy();
    expect(typeof taken).toBe('string');
  });

  it('puts a NAMED pursuer on the route the evidence recorded', () => {
    const m = post();
    useGameStore.getState().tickBounties(m.bounty!.pickupAtTick);
    const tracers = useNetworkStore.getState().tracers;
    expect(tracers).toHaveLength(1);
    expect(tracers[0]!.route).toEqual(ROUTE);
    expect(tracers[0]!.handle).toBe(bounties()[0]!.bounty!.takenBy);
    expect(tracers[0]!.bountyId).toBe(m.id);
  });

  it('marks an agent as racing at the gateway — the destination is you', () => {
    const m = post();
    useGameStore.getState().tickBounties(m.bounty!.pickupAtTick);
    const hunter = useNetworkStore
      .getState()
      .npcAgents.find((n) => n.raceMissionId === m.id);
    expect(hunter).toBeTruthy();
    expect(hunter!.raceTargetId).toBe('gateway');
    expect(hunter!.handle).toBe(bounties()[0]!.bounty!.takenBy);
  });

  it('promotes exactly once, however often the tick runs', () => {
    const m = post();
    const at = m.bounty!.pickupAtTick;
    useGameStore.getState().tickBounties(at);
    const first = bounties()[0]!.bounty!.takenBy;
    useGameStore.getState().tickBounties(at + 1);
    useGameStore.getState().tickBounties(at + 99);
    expect(bounties()[0]!.bounty!.takenBy).toBe(first);
    expect(useNetworkStore.getState().tracers).toHaveLength(1);
  });

  it('two bounties produce two distinguishable named pursuers', () => {
    const base = {
      reportedById: 'corp-b',
      reportedByName: 'HOST corp-b',
      employer: 'ACME',
      severity: 0.7,
      securityLevel: 3,
    };
    useNetworkStore.setState({
      tracers: [],
      servers: [host('corp-b', [playerLog('fp-1'), playerLog('fp-2')])],
    });
    useGameStore.getState().postBounty({ ...base, logId: 'fp-1' });
    useGameStore.getState().postBounty({ ...base, logId: 'fp-2' });
    const latest = Math.max(...bounties().map((b) => b.bounty!.pickupAtTick));
    useGameStore.getState().tickBounties(latest);
    const tracers = useNetworkStore.getState().tracers;
    expect(tracers).toHaveLength(2);
    expect(new Set(tracers.map((t) => t.bountyId)).size).toBe(2);
    for (const t of tracers) expect(t.handle).toBeTruthy();
  });

  it('takes the job but sends nobody when the footprint recorded no route', () => {
    // No trail to walk. The market truth (somebody took it) still holds; the
    // pursuit does not, and inventing one would be a lie.
    useNetworkStore.setState({
      tracers: [],
      servers: [host('corp-b', [playerLog('fp-1', { route: undefined })])],
    });
    const m = post();
    useGameStore.getState().tickBounties(m.bounty!.pickupAtTick);
    expect(bounties()[0]!.bounty!.takenBy).toBeTruthy();
    expect(useNetworkStore.getState().tracers).toHaveLength(0);
  });
});

describe('gameStore — the four counterplays', () => {
  const post = (logId = 'fp-1') => {
    useGameStore.getState().postBounty({
      logId,
      reportedById: 'corp-b',
      reportedByName: 'HOST corp-b',
      employer: 'ACME',
      severity: 0.7,
      securityLevel: 3,
    });
    return useGameStore.getState().missions.find((m) => m.bounty!.evidenceLogId === logId)!;
  };

  beforeEach(() => {
    useGameStore.setState({ missions: [], credits: 100000 });
    usePlayerStore.getState().resetAll();
    useNetworkStore.setState({ tracers: [], servers: [host('corp-b', [playerLog('fp-1')])] });
  });

  it('SCRUB before pickup kills the contract outright', () => {
    post();
    useNetworkStore.getState().scrubServerLogs('corp-b');
    expect(bounties()).toHaveLength(0);
  });

  it('SCRUB after pickup does NOT call them off — the asymmetry the window exists for', () => {
    const m = post();
    useGameStore.getState().tickBounties(m.bounty!.pickupAtTick);
    expect(bounties()[0]!.bounty!.takenBy).toBeTruthy();
    useNetworkStore.getState().scrubServerLogs('corp-b');
    expect(bounties()).toHaveLength(1);
    expect(bounties()[0]!.bounty!.takenBy).toBeTruthy();
  });

  it('FALSIFY retargets the contract at the decoy', () => {
    post();
    useNetworkStore.getState().overwriteServerLogs('corp-b', '9.9.9.9');
    expect(bounties()[0]!.bounty!.divertedTo).toBe('9.9.9.9');
  });

  it('FALSIFY works even after pickup — that is what makes LogForge premium', () => {
    const m = post();
    useGameStore.getState().tickBounties(m.bounty!.pickupAtTick);
    useNetworkStore.getState().overwriteServerLogs('corp-b', '8.8.4.4');
    expect(bounties()[0]!.bounty!.divertedTo).toBe('8.8.4.4');
  });

  it('a diverted contract is never picked up afterwards', () => {
    const m = post();
    useNetworkStore.getState().overwriteServerLogs('corp-b', '1.2.3.4');
    useGameStore.getState().tickBounties(m.bounty!.pickupAtTick + 500);
    expect(bounties()[0]!.bounty!.takenBy).toBeUndefined();
  });

  it('BUY OUT costs credits, clears the listing and dents standing with the underground', () => {
    const m = post();
    const before = usePlayerStore.getState().ethics;
    const credits = useGameStore.getState().credits;
    const r = useGameStore.getState().buyOutBounty(m.id);
    expect(r.ok).toBe(true);
    expect(useGameStore.getState().credits).toBe(credits - m.bounty!.buyoutCost);
    expect(bounties()).toHaveLength(0);
    expect(usePlayerStore.getState().ethics).toBeLessThan(before);
  });

  it('BUY OUT is refused when you cannot afford it, and changes nothing', () => {
    const m = post();
    useGameStore.setState({ credits: 10 });
    const r = useGameStore.getState().buyOutBounty(m.id);
    expect(r.ok).toBe(false);
    expect(useGameStore.getState().credits).toBe(10);
    expect(bounties()).toHaveLength(1);
  });

  it('BUY OUT is unavailable once an operator holds it', () => {
    const m = post();
    useGameStore.getState().tickBounties(m.bounty!.pickupAtTick);
    const credits = useGameStore.getState().credits;
    expect(useGameStore.getState().buyOutBounty(m.id).ok).toBe(false);
    expect(useGameStore.getState().credits).toBe(credits);
    expect(bounties()).toHaveLength(1);
  });

  it('SURVIVING pays standing and counts as a trace escape', () => {
    const m = post();
    const rating = usePlayerStore.getState().rating;
    const escapes = usePlayerStore.getState().totalTraceEscapes;
    useGameStore.getState().resolveBountySurvived(m.id);
    expect(usePlayerStore.getState().rating).toBeGreaterThan(rating);
    expect(usePlayerStore.getState().totalTraceEscapes).toBe(escapes + 1);
    expect(useGameStore.getState().missions.find((x) => x.id === m.id)!.failed).toBe(true);
  });

  it('surviving pays once, not once per tick', () => {
    const m = post();
    useGameStore.getState().resolveBountySurvived(m.id);
    const rating = usePlayerStore.getState().rating;
    useGameStore.getState().resolveBountySurvived(m.id);
    useGameStore.getState().resolveBountySurvived(m.id);
    expect(usePlayerStore.getState().rating).toBe(rating);
  });

  it('a stalled hunter is resolved as shaken by the tracer tick', () => {
    const m = post();
    useGameStore.getState().tickBounties(m.bounty!.pickupAtTick);
    expect(useNetworkStore.getState().tracers).toHaveLength(1);
    // Scrub the whole route so the trail goes cold at the first hop back.
    useNetworkStore.setState({
      servers: [
        host('corp-b', [playerLog('fp-1', { deleted: true })]),
        host('isp-a', [playerLog('pl-isp', { deleted: true })]),
      ],
    });
    const rating = usePlayerStore.getState().rating;
    useNetworkStore.getState().tickTracers(m.bounty!.pickupAtTick + 500);
    expect(useNetworkStore.getState().tracers).toHaveLength(0);
    expect(usePlayerStore.getState().rating).toBeGreaterThan(rating);
    expect(useGameStore.getState().missions.find((x) => x.id === m.id)!.failed).toBe(true);
  });

  it('an ordinary anonymous pursuer is untouched by any of this', () => {
    // The elite FSB tracer has no bounty id and must not resolve as "shaken".
    useNetworkStore.setState({
      tracers: [
        {
          id: 'plain',
          route: ROUTE,
          rank: 0,
          passed: 0,
          lastTick: 0,
          stalledAt: 'isp-a',
          caught: false,
        },
      ],
      servers: [host('isp-a', [playerLog('x', { deleted: true })])],
    });
    useNetworkStore.getState().tickTracers(500);
    expect(useNetworkStore.getState().tracers).toHaveLength(1);
  });
});
