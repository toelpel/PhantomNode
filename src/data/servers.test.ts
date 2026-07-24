import { describe, it, expect, afterEach } from 'vitest';
import { getServerById, publishRuntimeServers, WORLD_SERVERS } from './servers';

// Regression for the procgen-node blind spot: getServerById used to search only
// the hand-placed WORLD_SERVERS, so runtime-spawned nodes (cloud farms, IoT
// meshes, exchanges) resolved to `undefined`. The hack UI, phishing and
// cold-approach overlays all look their target up through it — a null target
// left the trace running against a window rendered on missing data.
describe('getServerById runtime resolution', () => {
  // Leave the resolver as the tests found it — other suites read through it.
  afterEach(() => publishRuntimeServers(WORLD_SERVERS));

  it('resolves a hand-placed server from the fallback list', () => {
    publishRuntimeServers(WORLD_SERVERS);
    expect(getServerById('gateway')?.id).toBe('gateway');
  });

  it('does not resolve a procgen id that is not in WORLD_SERVERS', () => {
    publishRuntimeServers(WORLD_SERVERS);
    expect(getServerById('cloud-terracotta')).toBeUndefined();
  });

  it('resolves a procgen node once the live list is published', () => {
    const base = WORLD_SERVERS[0]!;
    const spawned = { ...base, id: 'cloud-terracotta', name: 'TerracottaCloud' };
    publishRuntimeServers([...WORLD_SERVERS, spawned]);

    const found = getServerById('cloud-terracotta');
    expect(found?.name).toBe('TerracottaCloud');
    // Hand-placed servers still resolve through the same live list.
    expect(getServerById('gateway')?.id).toBe('gateway');
  });
});
