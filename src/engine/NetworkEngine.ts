import type { SecurityLevel, ServerType, WorldServer } from '../types/network';
import type { Sector } from '../types/sector';
import { PingEngine } from './PingEngine';

/**
 * Procgen world expansion. As the player's reputation climbs new "outer
 * sectors" of the network unlock — IoT cluster, cloud farm, crypto exchange
 * ring, deep darknet mesh. Each cluster:
 *   • is seeded by the player's gateway id (so the world is reproducible
 *     between sessions but unique per save)
 *   • is anchored to one or two existing servers (so it's reachable via
 *     bounce route)
 *   • sits outside the original 960×620 viewBox so the hand-placed core
 *     map stays untouched
 *
 * Each cluster spawns once when the rating threshold is crossed. The
 * cluster id prefix (`pg-`) lets the persistence layer round-trip them
 * without special handling — they're just regular WorldServers.
 */

export interface ClusterSpec {
  id: string;
  name: string;
  minRating: number;
  type: ServerType;
  sector: Sector;
  count: number;
  /** Security level range, picked uniformly from [min, max]. */
  sec: [SecurityLevel, SecurityLevel];
  /** Bounding box (inclusive) for the spawned nodes' positions. */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** Existing server ids that act as routing anchors into the cluster. */
  anchors: string[];
  /** Banner shown in the news ticker / toast on spawn. */
  bannerLabel: string;
  /** Procgen owner names — picked uniformly per node. */
  owners: string[];
  /**
   * Identity-provider clusters only: when true, the cluster head is stamped as
   * an SSO node that `federates` its (existing) anchor tenants — the downstream
   * hosts a forged federation token later pre-solves. Leave unset for every
   * other cluster.
   */
  federatesAnchors?: boolean;
}

/**
 * The outer world unfolds in SEVEN small, staggered waves rather than four big
 * dumps. Rationale (Phase 5.11 follow-up): the hand-placed core is fully
 * revealed in a minute or two, so if the next surface only appears at rating 12
 * the map sits frozen through the whole early game — exactly the window where a
 * player asks "is this all there is?". So the first wave lands at rating 4 and a
 * new surface resolves roughly every ~6 rating points, each wave 2–4 nodes.
 *
 * Clusters that used to be one 5–6 node block are split into two sub-waves
 * (`-a`/`-b`) with their own thresholds, ids and position sub-bands, so they
 * arrive apart and hang off different anchors (more route entry points). Total
 * node count is unchanged at 20; only the pacing is. Ordering here is by
 * minRating so the intended reveal sequence reads top-to-bottom.
 */
export const CLUSTERS: ClusterSpec[] = [
  {
    id: 'iot-a',
    name: 'IoT camera mesh',
    minRating: 4,
    type: 'iot',
    sector: 'logistics',
    count: 3,
    sec: [1, 2],
    // South band (west half), below the existing 0..620 map.
    box: { x0: 80, y0: 760, x1: 480, y1: 1040 },
    anchors: ['isp-alpha'],
    bannerLabel: 'IoT camera mesh appeared',
    owners: ['CityCam', 'TraffSense', 'AeroPark'],
  },
  {
    id: 'telecom',
    name: 'carrier network',
    minRating: 8,
    type: 'corporate',
    sector: 'telecom',
    count: 3,
    sec: [2, 3],
    // West band, left of the hand-placed core map.
    box: { x0: -520, y0: 300, x1: -160, y1: 600 },
    anchors: ['isp-alpha', 'isp-gamma'],
    bannerLabel: 'carrier network surfaces',
    owners: ['NovaCell', 'OrbitTel', 'PacRim Mobile', 'Cellwave'],
  },
  {
    id: 'iot-b',
    name: 'IoT sensor grid',
    minRating: 10,
    type: 'iot',
    sector: 'logistics',
    count: 3,
    sec: [1, 2],
    // South band (east half).
    box: { x0: 480, y0: 760, x1: 880, y1: 1040 },
    anchors: ['isp-beta'],
    bannerLabel: 'IoT sensor grid resolves',
    owners: ['BinaSmart', 'GridSure', 'MeterLink'],
  },
  {
    id: 'ics',
    name: 'utility SCADA grid',
    minRating: 14,
    type: 'iot',
    sector: 'ics',
    count: 3,
    sec: [2, 3],
    // South-east band, wired near the infrastructure/energy anchors.
    box: { x0: 940, y0: 620, x1: 1300, y1: 900 },
    anchors: ['corp-vance', 'isp-beta'],
    bannerLabel: 'utility SCADA grid surfaces',
    owners: ['GridCore', 'MeridianPower', 'AquaFlow Utility', 'IonGrid'],
  },
  {
    id: 'cloud-a',
    name: 'cloud farm',
    minRating: 16,
    type: 'cloud',
    sector: 'research',
    count: 3,
    sec: [2, 3],
    // North band (west half), above the existing map (negative y is in the viewBox).
    box: { x0: 100, y0: -340, x1: 500, y1: -80 },
    anchors: ['acad-archon'],
    bannerLabel: 'cloud farm spotted',
    owners: ['NimbusOne', 'TerracottaCloud', 'AzimuthIO'],
  },
  {
    id: 'gambling',
    name: 'casino network',
    minRating: 18,
    type: 'corporate',
    sector: 'gambling',
    count: 2,
    sec: [3, 4],
    // Deep east band, near the banks the mixer accounts touch.
    box: { x0: 1320, y0: 200, x1: 1560, y1: 460 },
    anchors: ['bank-helios', 'darknet-shade'],
    bannerLabel: 'casino network surfaces',
    owners: ['Golden Vault Casino', 'Neon Palace', 'RiverBet Group'],
  },
  {
    id: 'identity',
    name: 'identity federation',
    minRating: 20,
    type: 'cloud',
    sector: 'identity',
    count: 2,
    sec: [4, 5],
    // East-north band, near the corporate tenants it federates.
    box: { x0: 1040, y0: -260, x1: 1300, y1: -20 },
    anchors: ['corp-vantage', 'corp-kronos'],
    bannerLabel: 'identity provider comes online',
    owners: ['AuthZero', 'FederonID', 'KeyStone SSO'],
    federatesAnchors: true,
  },
  {
    id: 'mesh-a',
    name: 'darknet mesh',
    minRating: 22,
    type: 'mesh',
    sector: 'underground',
    count: 3,
    sec: [1, 3],
    // Deep south (west half), past the IoT band.
    box: { x0: 80, y0: 1120, x1: 480, y1: 1420 },
    anchors: ['darknet-shade'],
    bannerLabel: 'darknet mesh resolves',
    owners: ['Unknown'],
  },
  {
    id: 'cloud-b',
    name: 'cloud farm annex',
    minRating: 28,
    type: 'cloud',
    sector: 'research',
    count: 2,
    sec: [2, 3],
    // North band (east half).
    box: { x0: 500, y0: -340, x1: 880, y1: -80 },
    anchors: ['gov-nia'],
    bannerLabel: 'cloud annex spotted',
    owners: ['PallasNet', 'StratusMesh'],
  },
  {
    id: 'aerospace',
    name: 'satellite ground network',
    minRating: 30,
    type: 'government',
    sector: 'aerospace',
    count: 2,
    sec: [4, 5],
    // Far north-east — the ground stations sit past the gov cluster.
    box: { x0: 1040, y0: -560, x1: 1360, y1: -340 },
    anchors: ['gov-nia', 'gov-fsb'],
    bannerLabel: 'satellite ground network resolves',
    owners: ['Orbital Dynamics', 'SkyReach Systems', 'Helios Launch'],
  },
  {
    id: 'exchange',
    name: 'crypto exchange ring',
    minRating: 34,
    type: 'exchange',
    sector: 'crypto',
    count: 4,
    sec: [4, 5],
    // Far east — past the bank cluster.
    box: { x0: 1040, y0: 120, x1: 1260, y1: 480 },
    anchors: ['bank-helios', 'bank-archipelago'],
    bannerLabel: 'crypto exchange ring online',
    owners: ['MintShade', 'ZeroSlippage', 'HelixCoin', 'BlackVault'],
  },
  {
    id: 'mesh-b',
    name: 'deep darknet mesh',
    minRating: 44,
    type: 'mesh',
    sector: 'underground',
    count: 2,
    sec: [1, 3],
    // Deep south (east half).
    box: { x0: 480, y0: 1120, x1: 880, y1: 1420 },
    anchors: ['darknet-void'],
    bannerLabel: 'deep mesh resolves',
    owners: ['Unknown'],
  },
];

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = t;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFromString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * A generated host's address — never one the ping catalog has claimed.
 *
 * The first octet's 10..249 range overlaps several of those addresses
 * (`192.168.1.1`, `224.0.0.1`, `169.254.0.1` are all reachable here), and a
 * generated host holding one would silently eat that easter egg: the address
 * would resolve to a real box and the special reply would never fire again for
 * that save. Rerolling is the mechanism; the invariant test over seeds is the
 * guard. The loop is bounded and, in practice, never runs twice.
 */
function randIp(rng: () => number): string {
  for (let attempt = 0; attempt < 8; attempt++) {
    const ip = `${10 + Math.floor(rng() * 240)}.${Math.floor(rng() * 256)}.${Math.floor(rng() * 256)}.${1 + Math.floor(rng() * 254)}`;
    if (!PingEngine.isReserved(ip)) return ip;
  }
  // Unreachable in practice: the reserved set is a handful of addresses out of
  // ~4 billion. Falling back inside 100.64/10 (carrier-grade NAT, reserved for
  // exactly this kind of "must not collide" use) keeps it well clear.
  return `100.${64 + Math.floor(rng() * 63)}.${Math.floor(rng() * 256)}.${1 + Math.floor(rng() * 254)}`;
}

export class NetworkEngine {
  /**
   * Decide which clusters should be active for the given rating, then
   * return any nodes that need spawning (i.e. clusters not already in the
   * world). The returned servers are NEW — caller appends them to the
   * world and ALSO patches each anchor's `connections` to add the cluster
   * head so the route graph stays consistent.
   */
  static expandWorld(opts: {
    rating: number;
    seedKey: string;
    existing: WorldServer[];
  }): {
    newServers: WorldServer[];
    anchorPatches: Array<{ anchorId: string; addConnectionIds: string[] }>;
    spawnedClusters: ClusterSpec[];
  } {
    const newServers: WorldServer[] = [];
    const anchorPatches: Array<{ anchorId: string; addConnectionIds: string[] }> = [];
    const spawnedClusters: ClusterSpec[] = [];
    const existingIds = new Set(opts.existing.map((s) => s.id));

    for (const cluster of CLUSTERS) {
      if (opts.rating < cluster.minRating) continue;
      // Spawn-once: if any node from this cluster already exists, skip.
      const alreadySpawned = opts.existing.some((s) =>
        s.id.startsWith(`pg-${cluster.id}-`),
      );
      if (alreadySpawned) continue;

      const rng = mulberry32(seedFromString(`${opts.seedKey}|${cluster.id}`));
      const clusterIds: string[] = [];

      for (let i = 0; i < cluster.count; i++) {
        const id = `pg-${cluster.id}-${i.toString().padStart(2, '0')}`;
        if (existingIds.has(id)) continue;
        existingIds.add(id);
        clusterIds.push(id);

        const x =
          cluster.box.x0 + rng() * (cluster.box.x1 - cluster.box.x0);
        const y =
          cluster.box.y0 + rng() * (cluster.box.y1 - cluster.box.y0);
        const secSpan = cluster.sec[1] - cluster.sec[0];
        const sec = (cluster.sec[0] + Math.floor(rng() * (secSpan + 1))) as SecurityLevel;
        const owner =
          cluster.owners[Math.floor(rng() * cluster.owners.length)] ?? cluster.owners[0]!;
        const numberSuffix = String(100 + Math.floor(rng() * 900));
        const name = cluster.type === 'mesh'
          ? `Mesh Node ${numberSuffix}`
          : `${owner}-${numberSuffix}`;

        newServers.push({
          id,
          name,
          ip: randIp(rng),
          type: cluster.type,
          sector: cluster.sector,
          securityLevel: sec,
          proxies: Math.min(5, Math.max(1, sec)),
          passwordStrength: Math.min(5, Math.max(1, sec)),
          logs: [],
          x: Math.round(x),
          y: Math.round(y),
          owner,
          connections: [],
          hacked: false,
          owned: false,
        });
      }

      // Wire the cluster together as a sparse mesh: each node links to the
      // next + one random earlier sibling. Last node closes the loop.
      for (let i = 0; i < clusterIds.length; i++) {
        const a = clusterIds[i]!;
        const node = newServers.find((s) => s.id === a)!;
        if (i > 0) {
          const prev = clusterIds[i - 1]!;
          if (!node.connections.includes(prev)) node.connections.push(prev);
          const prevNode = newServers.find((s) => s.id === prev)!;
          if (!prevNode.connections.includes(a)) prevNode.connections.push(a);
        }
        if (i > 1 && rng() < 0.5) {
          const partner = clusterIds[Math.floor(rng() * i)]!;
          if (!node.connections.includes(partner)) node.connections.push(partner);
          const partnerNode = newServers.find((s) => s.id === partner)!;
          if (!partnerNode.connections.includes(a)) partnerNode.connections.push(a);
        }
      }

      // Anchor each cluster: pick the cluster head + (count > 3 ? tail too)
      // and link to one anchor each so there's a real bounce-route entry.
      const head = clusterIds[0];
      const tail = clusterIds[clusterIds.length - 1];
      const anchors = cluster.anchors.filter((id) => existingIds.has(id));
      if (head && anchors[0]) {
        anchorPatches.push({
          anchorId: anchors[0],
          addConnectionIds: [head],
        });
        const headNode = newServers.find((s) => s.id === head);
        if (headNode && !headNode.connections.includes(anchors[0])) {
          headNode.connections.push(anchors[0]);
        }
      }
      if (tail && tail !== head && anchors[1]) {
        anchorPatches.push({
          anchorId: anchors[1],
          addConnectionIds: [tail],
        });
        const tailNode = newServers.find((s) => s.id === tail);
        if (tailNode && !tailNode.connections.includes(anchors[1])) {
          tailNode.connections.push(anchors[1]);
        }
      }

      // Identity providers: the head node federates its anchor tenants — the
      // downstream hosts that trust its tokens (the supply-chain pivot).
      if (cluster.federatesAnchors && head && anchors.length > 0) {
        const headNode = newServers.find((s) => s.id === head);
        if (headNode) headNode.federates = [...anchors];
      }

      spawnedClusters.push(cluster);
    }

    return { newServers, anchorPatches, spawnedClusters };
  }
}
