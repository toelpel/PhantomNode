import { afterEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';
import { LogEngine } from '../engine/LogEngine';
import type { LogEntry, WorldServer } from '../types/network';

/**
 * LogForge: overwriting a footprint retargets its source and marks it
 * overwritten — so it survives an elite pursuer's undelete and diverts an
 * ordinary tracer onto the decoy (the falsify-source primitive, surfaced).
 */
const host = (logs: LogEntry[]): WorldServer => ({
  id: 'h1',
  name: 'Host',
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

afterEach(() => useNetworkStore.setState({ servers: [] }));

describe('networkStore.overwriteServerLogs', () => {
  it('retargets the source and marks player prints overwritten', () => {
    useNetworkStore.setState({
      servers: [
        host([
          { id: 'p1', timestamp: 0, sourceIp: 'me', action: 'a', deleted: false, player: true },
          { id: 'x1', timestamp: 0, sourceIp: 'lore', action: 'b', deleted: false }, // non-player
        ]),
      ],
    });
    useNetworkStore.getState().overwriteServerLogs('h1', '9.9.9.9');
    const logs = useNetworkStore.getState().servers[0]!.logs;
    const mine = logs.find((l) => l.id === 'p1')!;
    expect(mine.overwritten).toBe(true);
    expect(mine.deleted).toBe(false);
    expect(mine.sourceIp).toBe('9.9.9.9');
    expect(LogEngine.hopLogState(mine)).toBe('overwritten');
    // Non-player lore log untouched.
    expect(logs.find((l) => l.id === 'x1')!.overwritten).toBeUndefined();
  });

  it('an overwritten hop diverts an ordinary tracer but not an elite one', () => {
    // Direct LogEngine check on the resulting state.
    const overwritten = LogEngine.falsify(
      { id: 'p', timestamp: 0, sourceIp: 'me', action: 'a', deleted: false, player: true },
      'decoy',
    );
    expect(LogEngine.passesHop(LogEngine.hopLogState(overwritten), LogEngine.UNDELETE_RANK).passes).toBe(false);
    expect(
      LogEngine.passesHop(LogEngine.hopLogState(overwritten), LogEngine.OVERWRITE_RECOVER_RANK).passes,
    ).toBe(true);
  });
});
