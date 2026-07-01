import type { ServerType, WorldServer } from '../types/network';
import type { Sector } from '../types/sector';
import { SECTOR_META } from '../types/sector';
import { isHopMonitored } from '../store/nemesisStore';

/**
 * NetListEngine — pure list model for the mobile NetView (PRD #21, slice 3).
 *
 * The desktop renders the world as a pannable SVG graph; the phone can't. This
 * flattens the same network state into a sorted, filtered, labelled list of
 * rows, deriving exactly what the mobile UI needs to render (masked ghosts,
 * ◉ WATCHED monitored hops, target/route flags) — no React, no store mutation,
 * so it's unit-testable in the node env. `isHopMonitored` is the same pure
 * predicate the NetMap uses, kept as the single source of the WATCHED rule.
 */

export const MASKED_NAME = '???';
export const MASKED_IP = '?.?.?.?';

export type NetSort = 'security' | 'sector' | 'name';
export type NetFilter = 'all' | 'discovered' | 'ghost';

export interface MobileServerRow {
  id: string;
  /** Display name — masked for ghosts. */
  name: string;
  /** Display IP — masked for ghosts. */
  ip: string;
  type: ServerType;
  sector: Sector;
  securityLevel: number;
  proxies: number;
  state: 'discovered' | 'ghost';
  /** ◉ WATCHED — a worn hop the FSB has fingerprinted (speeds the trace). */
  monitored: boolean;
  /** The active contract's target. */
  isTarget: boolean;
  /** Already a hop in the current bounce route. */
  inRoute: boolean;
  hacked: boolean;
  owned: boolean;
}

export interface BuildOpts {
  discovered: ReadonlySet<string>;
  ghosts: ReadonlySet<string>;
  histogram: Record<string, number>;
  activeMissionTarget?: string | null;
  route?: readonly string[];
  sort?: NetSort;
  filter?: NetFilter;
}

/**
 * Build the ordered row list. Ordering: the active target is pinned first, then
 * discovered nodes before ghosts, then by the chosen sort key. The gateway
 * (your origin, never a target) is excluded.
 */
export function buildMobileServerList(
  servers: readonly WorldServer[],
  opts: BuildOpts,
): MobileServerRow[] {
  const {
    discovered,
    ghosts,
    histogram,
    activeMissionTarget = null,
    route = [],
    sort = 'security',
    filter = 'all',
  } = opts;

  const routeSet = new Set(route);

  const rows: MobileServerRow[] = [];
  for (const s of servers) {
    if (s.type === 'gateway') continue;
    const isDiscovered = discovered.has(s.id);
    const isGhost = !isDiscovered && ghosts.has(s.id);
    if (!isDiscovered && !isGhost) continue; // fog of war
    const state = isDiscovered ? 'discovered' : 'ghost';
    if (filter === 'discovered' && state !== 'discovered') continue;
    if (filter === 'ghost' && state !== 'ghost') continue;

    rows.push({
      id: s.id,
      name: isGhost ? MASKED_NAME : s.name,
      ip: isGhost ? MASKED_IP : s.ip,
      type: s.type,
      sector: s.sector,
      securityLevel: s.securityLevel,
      proxies: s.proxies,
      state,
      monitored: state === 'discovered' && isHopMonitored(s.id, histogram),
      isTarget: s.id === activeMissionTarget,
      inRoute: routeSet.has(s.id),
      hacked: s.hacked,
      owned: s.owned,
    });
  }

  const byKey = (a: MobileServerRow, b: MobileServerRow): number => {
    if (sort === 'security') {
      if (b.securityLevel !== a.securityLevel)
        return b.securityLevel - a.securityLevel; // hardest first
      return a.name.localeCompare(b.name);
    }
    if (sort === 'sector') {
      const la = SECTOR_META[a.sector].label;
      const lb = SECTOR_META[b.sector].label;
      if (la !== lb) return la.localeCompare(lb);
      return a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  };

  rows.sort((a, b) => {
    // Active target pinned to the very top.
    if (a.isTarget !== b.isTarget) return a.isTarget ? -1 : 1;
    // Discovered (actionable) before ghosts (need probing first).
    const rank = (r: MobileServerRow) => (r.state === 'discovered' ? 0 : 1);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return byKey(a, b);
  });

  return rows;
}
