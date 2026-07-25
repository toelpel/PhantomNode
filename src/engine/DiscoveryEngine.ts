import type { WorldServer } from '../types/network';

/**
 * Discovery rules — pure functions, no React, no store.
 *
 * Concept:
 *   • "Discovered" servers are fully visible on the NetMap (name, IP, sec).
 *   • "Ghost" servers are sensed by the Scanner module: visible as faint
 *     outlines with masked IP. The Scanner range governs how many hops out
 *     from a known node the ghosts extend.
 *   • Anything past the scanner range is hidden (not rendered).
 *
 * Discovery sources (in priority order):
 *   1. Boot reveal — gateway + the two ISPs you're physically wired into
 *      + the darknet-void backdoor the previous gateway owner left behind.
 *   2. Active probe — click a ghost, scanner resolves it after N ticks.
 *      N = 35 - scannerLevel * 5  → L1 = 30 ticks, L5 = 10 ticks.
 *   3. Link harvest — successfully hacking a server reveals the first two
 *      of its `connections` (by id-sort) as fully discovered. The hacked
 *      server's routing table is yours.
 *   4. Mission auto-reveal — accepting a contract reveals the target server
 *      so the player can plan a route. Hops in between are up to them.
 */

export const SCANNER_RANGE_BY_LEVEL: Record<number, number> = {
  1: 1,
  2: 2,
  3: 2,
  4: 3,
  5: 4,
};

export const SCANNER_PROBE_TICKS_BY_LEVEL: Record<number, number> = {
  1: 30,
  2: 24,
  3: 18,
  4: 13,
  5: 9,
};

export class DiscoveryEngine {
  static rangeForLevel(level: number): number {
    return SCANNER_RANGE_BY_LEVEL[Math.max(1, Math.min(5, level))] ?? 1;
  }

  /**
   * Effective scanner range with a transient boost added on top of the hardware
   * level — piggybacking a breached satellite's uplink widens your reach map-wide
   * for a window (UPLINK PIGGYBACK). Additive so a better scanner still reaches
   * further: the satellite is a temporary reach *bonus*, not a replacement. A
   * non-positive bonus is a no-op.
   */
  static boostedRange(level: number, bonus: number): number {
    return this.rangeForLevel(level) + Math.max(0, bonus);
  }

  static probeTicksForLevel(level: number): number {
    return SCANNER_PROBE_TICKS_BY_LEVEL[Math.max(1, Math.min(5, level))] ?? 30;
  }

  /**
   * BFS from any discovered node up to `range` hops. Returns server ids that
   * are ghosts — not yet discovered themselves, but visible as outlines.
   */
  static computeGhosts(
    servers: WorldServer[],
    discovered: ReadonlySet<string>,
    range: number,
  ): Set<string> {
    const ghosts = new Set<string>();
    if (range <= 0) return ghosts;
    const byId = new Map<string, WorldServer>();
    servers.forEach((s) => byId.set(s.id, s));

    // Multi-source BFS — frontier seeded with every discovered node.
    const dist = new Map<string, number>();
    const frontier: string[] = [];
    discovered.forEach((id) => {
      if (byId.has(id)) {
        dist.set(id, 0);
        frontier.push(id);
      }
    });

    let head = 0;
    while (head < frontier.length) {
      const id = frontier[head]!;
      head++;
      const d = dist.get(id) ?? 0;
      if (d >= range) continue;
      const node = byId.get(id);
      if (!node) continue;
      for (const nbId of node.connections) {
        if (dist.has(nbId)) continue;
        dist.set(nbId, d + 1);
        frontier.push(nbId);
        if (!discovered.has(nbId)) ghosts.add(nbId);
      }
    }
    return ghosts;
  }

  /**
   * Harvest neighbours after a successful hack. Scanner level governs count:
   * L1=1, L2=2, L3=2, L4=3, L5=3.
   *
   * Selection prefers neighbours in **undiscovered sectors** so each hack
   * tends to open a new genre of node rather than re-revealing variants of
   * the same sector. Falls back to id-sort within sector bucket.
   */
  static harvestFromHack(
    hackedServer: WorldServer,
    discovered: ReadonlySet<string>,
    servers: WorldServer[],
    scannerLevel: number,
  ): string[] {
    const harvestCount = scannerLevel >= 4 ? 3 : scannerLevel >= 2 ? 2 : 1;
    const byId = new Map<string, WorldServer>();
    servers.forEach((s) => byId.set(s.id, s));

    const candidates = hackedServer.connections
      .filter((id) => !discovered.has(id))
      .map((id) => byId.get(id))
      .filter((s): s is WorldServer => !!s);

    if (candidates.length === 0) return [];

    // Build the "known sector" set from currently discovered servers.
    const knownSectors = new Set<string>();
    discovered.forEach((id) => {
      const s = byId.get(id);
      if (s) knownSectors.add(s.sector);
    });

    // Two buckets: novel sectors (preferred) and known sectors.
    const novel = candidates.filter((s) => !knownSectors.has(s.sector));
    const known = candidates.filter((s) => knownSectors.has(s.sector));
    const ordered = [...novel.sort((a, b) => a.id.localeCompare(b.id)),
      ...known.sort((a, b) => a.id.localeCompare(b.id))];
    return ordered.slice(0, harvestCount).map((s) => s.id);
  }
}
