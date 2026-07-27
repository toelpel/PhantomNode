import { beforeEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';
import { usePlayerStore } from './playerStore';
import { LogEngine } from '../engine/LogEngine';
import { getSoftwareById } from '../data/software';
import type { LogEntry, WorldServer } from '../types/network';

/**
 * The scrub writes the KIND of hole the owned scrubber leaves, and re-scrubbing
 * with a better tool upgrades an earlier, sloppier job.
 */

const playerLog = (id: string, over: Partial<LogEntry> = {}): LogEntry => ({
  id,
  timestamp: 0,
  sourceIp: 'x',
  action: 'root shell',
  deleted: false,
  player: true,
  severity: 0.8,
  noticeAtTick: 500,
  ...over,
});

const host = (logs: LogEntry[]): WorldServer => ({
  id: 'corp-b',
  name: 'HOST corp-b',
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

const logs = () => useNetworkStore.getState().servers[0]!.logs;

/**
 * Own exactly this scrubber, and nothing else in the category. Also gives the
 * gateway enough hardware to RUN it — the grade you get is capped by what your
 * gateway can actually run, which is asserted separately below.
 */
function ownScrubber(id: string | null) {
  const keep = usePlayerStore
    .getState()
    .software.filter((t) => t.category !== 'log_deleter');
  const tool = id ? getSoftwareById(id) : undefined;
  usePlayerStore.setState({
    software: tool ? [...keep, tool] : keep,
    hardware: { ...usePlayerStore.getState().hardware, ramGb: 64, cpuSlots: 4, cpuLevel: 8 },
  });
}

describe('networkStore.scrubServerLogs — evidence kinds', () => {
  beforeEach(() => {
    usePlayerStore.getState().resetAll();
    useNetworkStore.setState({ servers: [host([playerLog('fp-1')])] });
  });

  it('a cheap scrubber leaves the clumsiest kind', () => {
    ownScrubber('log-1');
    useNetworkStore.getState().scrubServerLogs('corp-b');
    expect(logs()[0]!.deleted).toBe(true);
    expect(logs()[0]!.evidence).toBe(LogEngine.evidenceFor(1));
  });

  it('the best scrubber leaves nothing to find', () => {
    ownScrubber('log-4');
    useNetworkStore.getState().scrubServerLogs('corp-b');
    expect(logs()[0]!.evidence).toBe('sealed');
    expect(LogEngine.leavesAnomaly(logs()[0]!.evidence)).toBe(false);
  });

  it('owning no scrubber at all still scrubs, at the clumsiest grade', () => {
    ownScrubber(null);
    useNetworkStore.getState().scrubServerLogs('corp-b');
    expect(logs()[0]!.deleted).toBe(true);
    expect(logs()[0]!.evidence).toBe('emptied');
  });

  it('is capped by what the gateway can RUN, not merely what is owned', () => {
    // log-4 wants 8GB; a starter board cannot run it, so an installed-but-
    // unrunnable tool must not grant its evidence grade.
    const keep = usePlayerStore
      .getState()
      .software.filter((t) => t.category !== 'log_deleter');
    usePlayerStore.setState({
      software: [...keep, getSoftwareById('log-4')!],
      hardware: { ...usePlayerStore.getState().hardware, ramGb: 2 },
    });
    useNetworkStore.getState().scrubServerLogs('corp-b');
    expect(logs()[0]!.evidence).not.toBe('sealed');
  });

  it('picks the BEST owned scrubber, not the first', () => {
    const keep = usePlayerStore
      .getState()
      .software.filter((t) => t.category !== 'log_deleter');
    usePlayerStore.setState({
      software: [...keep, getSoftwareById('log-3')!, getSoftwareById('log-1')!],
      hardware: { ...usePlayerStore.getState().hardware, ramGb: 64, cpuSlots: 4, cpuLevel: 8 },
    });
    useNetworkStore.getState().scrubServerLogs('corp-b');
    expect(logs()[0]!.evidence).toBe(LogEngine.evidenceFor(3));
  });

  it('re-scrubbing with a better tool UPGRADES the earlier sloppy job', () => {
    ownScrubber('log-1');
    useNetworkStore.getState().scrubServerLogs('corp-b');
    const first = logs()[0]!.evidence;
    ownScrubber('log-4');
    useNetworkStore.getState().scrubServerLogs('corp-b');
    expect(LogEngine.evidenceRank(logs()[0]!.evidence)).toBeGreaterThan(
      LogEngine.evidenceRank(first),
    );
    expect(logs()[0]!.evidence).toBe('sealed');
  });

  it('re-scrubbing with a worse tool never downgrades it', () => {
    ownScrubber('log-4');
    useNetworkStore.getState().scrubServerLogs('corp-b');
    ownScrubber('log-1');
    useNetworkStore.getState().scrubServerLogs('corp-b');
    expect(logs()[0]!.evidence).toBe('sealed');
  });

  it('leaves foreign logs alone', () => {
    useNetworkStore.setState({
      servers: [host([playerLog('fp-1'), playerLog('lore', { player: false })])],
    });
    ownScrubber('log-2');
    useNetworkStore.getState().scrubServerLogs('corp-b');
    const foreign = logs().find((l) => l.id === 'lore')!;
    expect(foreign.deleted).toBe(false);
    expect(foreign.evidence).toBeUndefined();
  });
});

describe('networkStore.tickLogNotices — a cheap scrub is a delay', () => {
  beforeEach(() => {
    usePlayerStore.getState().resetAll();
  });

  it('still notices a cheaply-scrubbed print, and heat is charged', () => {
    useNetworkStore.setState({ servers: [host([playerLog('fp-1')])] });
    ownScrubber('log-1');
    useNetworkStore.getState().scrubServerLogs('corp-b');
    const before = usePlayerStore.getState().heat;
    useNetworkStore.getState().tickLogNotices(500);
    expect(logs()[0]!.noticed).toBe(true);
    expect(usePlayerStore.getState().heat).toBeGreaterThan(before);
  });

  it('charges LESS than an untouched print would have', () => {
    useNetworkStore.setState({ servers: [host([playerLog('fp-1')])] });
    ownScrubber('log-1');
    useNetworkStore.getState().scrubServerLogs('corp-b');
    useNetworkStore.getState().tickLogNotices(500);
    const scrubbedHeat = usePlayerStore.getState().heat;

    usePlayerStore.getState().resetAll();
    useNetworkStore.setState({ servers: [host([playerLog('fp-1')])] });
    useNetworkStore.getState().tickLogNotices(500);
    expect(scrubbedHeat).toBeLessThan(usePlayerStore.getState().heat);
  });

  it('a well-scrubbed print is never noticed at all', () => {
    useNetworkStore.setState({ servers: [host([playerLog('fp-1')])] });
    ownScrubber('log-4');
    useNetworkStore.getState().scrubServerLogs('corp-b');
    const before = usePlayerStore.getState().heat;
    useNetworkStore.getState().tickLogNotices(9999);
    expect(logs()[0]!.noticed).toBeFalsy();
    expect(usePlayerStore.getState().heat).toBe(before);
  });

  it('a pre-ladder scrub stays as safe as it always was', () => {
    // No `evidence` field — the old flat delete. It must remain unnoticeable.
    useNetworkStore.setState({
      servers: [host([playerLog('fp-1', { deleted: true })])],
    });
    const before = usePlayerStore.getState().heat;
    useNetworkStore.getState().tickLogNotices(9999);
    expect(logs()[0]!.noticed).toBeFalsy();
    expect(usePlayerStore.getState().heat).toBe(before);
  });
});
