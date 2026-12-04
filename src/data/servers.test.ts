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

// The NetMap draws every host as a 112×40 card centred on (x, y), with a chip
// row above it. Two hosts closer than a card apart overlap on the map — the
// later one paints over the earlier one's name and security bar. Four pairs did
// (the identity databases were added into a layout that had no room for them),
// and it only showed once a second host of a pair was discovered mid-run.
describe('hand-placed map layout', () => {
  const CARD_W = 112;
  const CARD_H = 40;
  const CHIP_ROW = 16;

  it('places no two hosts close enough for their cards to overlap', () => {
    const clashes: string[] = [];
    for (let i = 0; i < WORLD_SERVERS.length; i++) {
      for (let j = i + 1; j < WORLD_SERVERS.length; j++) {
        const a = WORLD_SERVERS[i]!;
        const b = WORLD_SERVERS[j]!;
        const dx = Math.abs(a.x - b.x);
        const dy = Math.abs(a.y - b.y);
        if (dx < CARD_W + 8 && dy < CARD_H + CHIP_ROW) {
          clashes.push(`${a.id} ↔ ${b.id} (dx ${dx}, dy ${dy})`);
        }
      }
    }
    expect(clashes).toEqual([]);
  });
});
