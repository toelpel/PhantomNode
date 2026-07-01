import { describe, it, expect } from 'vitest';
import {
  buildMobileServerList,
  MASKED_NAME,
  MASKED_IP,
} from './NetListEngine';
import type { WorldServer } from '../types/network';
import type { Sector } from '../types/sector';

function srv(
  id: string,
  over: Partial<WorldServer> = {},
): WorldServer {
  return {
    id,
    name: id.toUpperCase(),
    ip: `10.0.0.${id.length}`,
    type: 'corporate',
    sector: 'finance' as Sector,
    securityLevel: 3,
    proxies: 2,
    passwordStrength: 2,
    logs: [],
    x: 0,
    y: 0,
    owner: 'acme',
    connections: [],
    hacked: false,
    owned: false,
    ...over,
  };
}

const WORLD: WorldServer[] = [
  srv('gateway', { type: 'gateway', name: 'GATEWAY' }),
  srv('bank', { securityLevel: 5, sector: 'finance', name: 'BANK' }),
  srv('acad', { securityLevel: 1, sector: 'research', name: 'ACAD' }),
  srv('corp', { securityLevel: 3, sector: 'biotech', name: 'CORP' }),
  srv('ghost1', { securityLevel: 4, name: 'SECRET' }),
];

const discovered = new Set(['gateway', 'bank', 'acad', 'corp']);
const ghosts = new Set(['ghost1']);

describe('buildMobileServerList', () => {
  it('excludes the gateway and fog-of-war nodes, keeps discovered + ghosts', () => {
    const rows = buildMobileServerList(WORLD, {
      discovered,
      ghosts,
      histogram: {},
    });
    const ids = rows.map((r) => r.id);
    expect(ids).not.toContain('gateway');
    expect(ids).toContain('bank');
    expect(ids).toContain('ghost1');
    expect(ids).toHaveLength(4);
  });

  it('masks ghost identity and marks its state', () => {
    const rows = buildMobileServerList(WORLD, {
      discovered,
      ghosts,
      histogram: {},
    });
    const g = rows.find((r) => r.id === 'ghost1')!;
    expect(g.state).toBe('ghost');
    expect(g.name).toBe(MASKED_NAME);
    expect(g.ip).toBe(MASKED_IP);
  });

  it('orders discovered before ghosts, hardest security first', () => {
    const rows = buildMobileServerList(WORLD, {
      discovered,
      ghosts,
      histogram: {},
      sort: 'security',
    });
    // Discovered nodes (bank 5, corp 3, acad 1) precede the ghost, and are
    // ordered by descending security.
    expect(rows.map((r) => r.id)).toEqual(['bank', 'corp', 'acad', 'ghost1']);
  });

  it('pins the active mission target to the very top', () => {
    const rows = buildMobileServerList(WORLD, {
      discovered,
      ghosts,
      histogram: {},
      activeMissionTarget: 'acad',
    });
    expect(rows[0].id).toBe('acad');
    expect(rows[0].isTarget).toBe(true);
  });

  it('tags monitored (◉ WATCHED) discovered hops from the histogram', () => {
    const rows = buildMobileServerList(WORLD, {
      discovered,
      ghosts,
      histogram: { bank: 3, corp: 1 },
    });
    expect(rows.find((r) => r.id === 'bank')!.monitored).toBe(true);
    expect(rows.find((r) => r.id === 'corp')!.monitored).toBe(false);
  });

  it('filters by discovery state', () => {
    const onlyGhosts = buildMobileServerList(WORLD, {
      discovered,
      ghosts,
      histogram: {},
      filter: 'ghost',
    });
    expect(onlyGhosts.map((r) => r.id)).toEqual(['ghost1']);

    const onlyDiscovered = buildMobileServerList(WORLD, {
      discovered,
      ghosts,
      histogram: {},
      filter: 'discovered',
    });
    expect(onlyDiscovered.every((r) => r.state === 'discovered')).toBe(true);
    expect(onlyDiscovered.map((r) => r.id)).not.toContain('ghost1');
  });

  it('flags route membership', () => {
    const rows = buildMobileServerList(WORLD, {
      discovered,
      ghosts,
      histogram: {},
      route: ['gateway', 'corp'],
    });
    expect(rows.find((r) => r.id === 'corp')!.inRoute).toBe(true);
    expect(rows.find((r) => r.id === 'bank')!.inRoute).toBe(false);
  });
});
