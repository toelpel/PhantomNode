import { afterEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';
import { usePlayerStore } from './playerStore';
import { TICKS_PER_HOP } from '../engine/TracerEngine';
import type { LogEntry, WorldServer } from '../types/network';

/**
 * Slice 3 store lifecycle: a serious footprint noticed while you're already hot
 * dispatches a tracer that walks your saved route; an all-clean route reaches the
 * gateway and spikes heat; a cold hop stalls it. (The delete/overwrite/rank
 * nuance is covered by the LogEngine + TracerEngine unit tests.)
 */

const ROUTE = ['gateway', 'isp-a', 'corp-b'];

const playerLog = (id: string, over: Partial<LogEntry> = {}): LogEntry => ({
  id,
  timestamp: 0,
  sourceIp: 'x',
  action: 'a',
  deleted: false,
  player: true,
  ...over,
});

const host = (id: string, logs: LogEntry[]): WorldServer => ({
  id,
  name: id,
  ip: '10.0.0.9',
  type: 'corporate',
  sector: 'core',
  securityLevel: 3,
  proxies: 1,
  passwordStrength: 1,
  x: 0,
  y: 0,
  owner: 'o',
  connections: [],
  hacked: true,
  owned: false,
  logs,
});

// corp-b is the target and carries the noticed, serious footprint (with route).
const footprint = (severity: number): LogEntry =>
  playerLog('fp-1', { severity, route: ROUTE, noticeAtTick: 10, action: 'root shell' });

function seed(opts: { heat: number; severity?: number; ispClean?: boolean }) {
  usePlayerStore.getState().resetAll();
  usePlayerStore.setState({ heat: opts.heat });
  useNetworkStore.setState({
    tracers: [],
    servers: [
      host('isp-a', opts.ispClean ? [playerLog('pl-isp')] : []),
      host('corp-b', [footprint(opts.severity ?? 0.7)]),
    ],
  });
}

describe('networkStore — asynchronous tracer (pursuer)', () => {
  afterEach(() => {
    useNetworkStore.setState({ tracers: [] });
    usePlayerStore.getState().resetAll();
  });

  it('dispatches a tracer for a serious footprint noticed while hot', () => {
    seed({ heat: 60 });
    useNetworkStore.getState().tickLogNotices(10);
    const tracers = useNetworkStore.getState().tracers;
    expect(tracers).toHaveLength(1);
    expect(tracers[0]!.route).toEqual(ROUTE);
  });

  it('does not dispatch while cool — the routine notice still fires', () => {
    seed({ heat: 10 });
    useNetworkStore.getState().tickLogNotices(10);
    expect(useNetworkStore.getState().tracers).toHaveLength(0);
  });

  it('does not dispatch for a minor footprint even while hot', () => {
    seed({ heat: 60, severity: 0.2 });
    useNetworkStore.getState().tickLogNotices(10);
    expect(useNetworkStore.getState().tracers).toHaveLength(0);
  });

  it('is idempotent — one footprint spawns at most one tracer', () => {
    seed({ heat: 60 });
    useNetworkStore.getState().tickLogNotices(10);
    useNetworkStore.getState().tickLogNotices(11);
    expect(useNetworkStore.getState().tracers).toHaveLength(1);
  });

  it('walks an all-clean route to the gateway, spikes heat, and retires', () => {
    seed({ heat: 60, ispClean: true });
    useNetworkStore.getState().tickLogNotices(10);
    const before = usePlayerStore.getState().heat;
    useNetworkStore.getState().tickTracers(10 + TICKS_PER_HOP * 5);
    expect(usePlayerStore.getState().heat).toBeGreaterThan(before); // caught
    expect(useNetworkStore.getState().tracers).toHaveLength(0); // retired
  });

  it('stalls at a hop with no reachable trail (cold), never catching', () => {
    // isp-a has NO player log → the trail is cold there; the tracer stalls.
    seed({ heat: 60, ispClean: false });
    useNetworkStore.getState().tickLogNotices(10);
    const before = usePlayerStore.getState().heat;
    useNetworkStore.getState().tickTracers(10 + TICKS_PER_HOP * 6);
    expect(usePlayerStore.getState().heat).toBe(before); // no catch
  });
});
