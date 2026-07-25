import { describe, it, expect } from 'vitest';
import { NetworkEngine, CLUSTERS } from './NetworkEngine';
import { WORLD_SERVERS } from '../data/servers';
import type { WorldServer } from '../types/network';

const SEED = 'gateway';

/** A fresh copy of the hand-placed world — expandWorld must never mutate input. */
function freshWorld(): WorldServer[] {
  return WORLD_SERVERS.map((s) => ({ ...s, connections: [...s.connections] }));
}

/**
 * Apply one expansion pass onto a world: merge the new servers and patch the
 * anchors, exactly as networkStore.applyWorldExpansion does. Returns the grown
 * world so a test can climb the rating ladder incrementally.
 */
function grow(world: WorldServer[], rating: number): WorldServer[] {
  const { newServers, anchorPatches } = NetworkEngine.expandWorld({
    rating,
    seedKey: SEED,
    existing: world,
  });
  const patched = world.map((srv) => {
    const patches = anchorPatches.filter((p) => p.anchorId === srv.id);
    if (patches.length === 0) return srv;
    const merged = new Set([
      ...srv.connections,
      ...patches.flatMap((p) => p.addConnectionIds),
    ]);
    return { ...srv, connections: Array.from(merged) };
  });
  return [...patched, ...newServers];
}

describe('NetworkEngine.expandWorld — gating', () => {
  it('spawns nothing below the earliest threshold', () => {
    const { newServers, spawnedClusters } = NetworkEngine.expandWorld({
      rating: 0,
      seedKey: SEED,
      existing: freshWorld(),
    });
    expect(newServers).toHaveLength(0);
    expect(spawnedClusters).toHaveLength(0);
  });

  it('lands the first wave early (rating 4) — the pacing fix', () => {
    // Regression pin: before the Phase 5.11 follow-up the first cluster only
    // appeared at rating 12, freezing the map through the whole early game.
    const { spawnedClusters } = NetworkEngine.expandWorld({
      rating: 4,
      seedKey: SEED,
      existing: freshWorld(),
    });
    expect(spawnedClusters.map((c) => c.id)).toEqual(['iot-a']);
    expect(CLUSTERS[0]!.minRating).toBeLessThanOrEqual(4);
  });

  it('reveals a new surface roughly every few rating points, not in big dumps', () => {
    // No single threshold should dump more than 4 nodes at once.
    for (const c of CLUSTERS) {
      expect(c.count).toBeLessThanOrEqual(4);
    }
    // Thresholds are strictly increasing so the reveal sequence is staggered.
    const ratings = CLUSTERS.map((c) => c.minRating);
    for (let i = 1; i < ratings.length; i++) {
      expect(ratings[i]!).toBeGreaterThan(ratings[i - 1]!);
    }
  });

  it('spawns exactly the clusters at or below the current rating', () => {
    const { spawnedClusters } = NetworkEngine.expandWorld({
      rating: 24,
      seedKey: SEED,
      existing: freshWorld(),
    });
    const expected = CLUSTERS.filter((c) => c.minRating <= 24).map((c) => c.id);
    expect(spawnedClusters.map((c) => c.id).sort()).toEqual(expected.sort());
  });
});

describe('NetworkEngine.expandWorld — spawn-once', () => {
  it('does not re-spawn a cluster already present in the world', () => {
    let world = grow(freshWorld(), 60); // spawn everything
    const before = world.length;
    // A second pass at the same rating must be a no-op.
    const { newServers, spawnedClusters } = NetworkEngine.expandWorld({
      rating: 60,
      seedKey: SEED,
      existing: world,
    });
    expect(newServers).toHaveLength(0);
    expect(spawnedClusters).toHaveLength(0);
    world = grow(world, 60);
    expect(world).toHaveLength(before);
  });

  it('climbing the ladder incrementally yields the same nodes as one jump', () => {
    // Data-driven so adding a cluster (a new sector wave) never breaks this:
    // the expected total is simply the sum of every cluster's node count.
    const expectedTotal = CLUSTERS.reduce((n, c) => n + c.count, 0);
    const thresholds = [...new Set(CLUSTERS.map((c) => c.minRating))].sort(
      (a, b) => a - b,
    );

    // Incremental: cross every threshold one at a time.
    let incremental = freshWorld();
    for (const r of thresholds) {
      incremental = grow(incremental, r);
    }
    const addedIncremental = incremental.length - WORLD_SERVERS.length;

    const oneJump = grow(freshWorld(), thresholds[thresholds.length - 1]! + 100);
    const addedJump = oneJump.length - WORLD_SERVERS.length;

    expect(addedIncremental).toBe(expectedTotal);
    expect(addedJump).toBe(expectedTotal);

    const idsInc = incremental.filter((s) => s.id.startsWith('pg-')).map((s) => s.id).sort();
    const idsJump = oneJump.filter((s) => s.id.startsWith('pg-')).map((s) => s.id).sort();
    expect(idsInc).toEqual(idsJump);
  });
});

describe('NetworkEngine.expandWorld — reachability & integrity', () => {
  const grown = grow(freshWorld(), 60);
  const pg = grown.filter((s) => s.id.startsWith('pg-'));

  it('gives every spawned node a unique pg- id', () => {
    const ids = pg.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id.startsWith('pg-')).toBe(true));
  });

  it('anchors every cluster so it is reachable from an existing server', () => {
    // Each spawned cluster must have at least one node linked back to a
    // pre-existing (non-pg) node, or the whole cluster is unroutable.
    const byId = new Map(grown.map((s) => [s.id, s]));
    for (const cluster of CLUSTERS) {
      const clusterNodes = pg.filter((s) => s.id.startsWith(`pg-${cluster.id}-`));
      expect(clusterNodes.length).toBe(cluster.count);
      const hasAnchorLink = clusterNodes.some((n) =>
        n.connections.some((cid) => {
          const nb = byId.get(cid);
          return nb && !nb.id.startsWith('pg-');
        }),
      );
      expect(hasAnchorLink).toBe(true);
    }
  });

  it('references only existing servers as anchors', () => {
    const worldIds = new Set(freshWorld().map((s) => s.id));
    const { anchorPatches } = NetworkEngine.expandWorld({
      rating: 60,
      seedKey: SEED,
      existing: freshWorld(),
    });
    anchorPatches.forEach((p) => expect(worldIds.has(p.anchorId)).toBe(true));
  });

  it('wires every cluster node into its own cluster (no orphans)', () => {
    for (const cluster of CLUSTERS) {
      const clusterNodes = pg.filter((s) => s.id.startsWith(`pg-${cluster.id}-`));
      clusterNodes.forEach((n) =>
        expect(n.connections.length).toBeGreaterThan(0),
      );
    }
  });

  it('names mesh nodes distinctly from owner-named clusters', () => {
    const mesh = pg.filter((s) => s.type === 'mesh');
    mesh.forEach((s) => expect(s.name.startsWith('Mesh Node ')).toBe(true));
    const iot = pg.filter((s) => s.type === 'iot');
    iot.forEach((s) => expect(s.name.startsWith('Mesh Node ')).toBe(false));
  });

  it('stamps an identity provider that federates real, existing tenants', () => {
    const byId = new Map(grown.map((s) => [s.id, s]));
    const idps = pg.filter((s) => s.sector === 'identity' && s.federates?.length);
    // At least one IdP head should carry trust edges.
    expect(idps.length).toBeGreaterThan(0);
    for (const idp of idps) {
      for (const tenantId of idp.federates!) {
        const tenant = byId.get(tenantId);
        expect(tenant).toBeDefined(); // federated tenant is a real server
        expect(tenant!.id).not.toBe(idp.id); // never itself
      }
    }
  });

  it('only stamps federates on identity-sector nodes', () => {
    const nonIdp = pg.filter((s) => s.sector !== 'identity');
    nonIdp.forEach((s) => expect(s.federates ?? []).toHaveLength(0));
  });
});

describe('NetworkEngine.expandWorld — determinism', () => {
  it('is reproducible for the same seed', () => {
    const a = grow(freshWorld(), 60).filter((s) => s.id.startsWith('pg-'));
    const b = grow(freshWorld(), 60).filter((s) => s.id.startsWith('pg-'));
    const shape = (arr: WorldServer[]) =>
      arr.map((s) => `${s.id}|${s.name}|${s.ip}|${s.x},${s.y}|${s.securityLevel}`).sort();
    expect(shape(a)).toEqual(shape(b));
  });

  it('produces a different world for a different seed', () => {
    const a = NetworkEngine.expandWorld({ rating: 60, seedKey: 'seed-A', existing: freshWorld() });
    const b = NetworkEngine.expandWorld({ rating: 60, seedKey: 'seed-B', existing: freshWorld() });
    const ips = (r: typeof a) => r.newServers.map((s) => s.ip).join(',');
    expect(ips(a)).not.toEqual(ips(b));
  });

  it('does not mutate the input world array', () => {
    const world = freshWorld();
    const snapshot = world.map((s) => `${s.id}:${s.connections.join('+')}`);
    NetworkEngine.expandWorld({ rating: 60, seedKey: SEED, existing: world });
    expect(world.map((s) => `${s.id}:${s.connections.join('+')}`)).toEqual(snapshot);
  });
});
