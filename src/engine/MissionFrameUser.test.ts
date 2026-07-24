import { describe, it, expect } from 'vitest';
import { MissionEngine, decoyIpFor } from './MissionEngine';
import { IdentityEngine } from './IdentityEngine';
import type { WorldServer } from '../types/network';
import type { RecordKind } from '../types/identity';

const registry = (id: string, kind: RecordKind): WorldServer => ({
  id, name: id, ip: '1.1.1.1', type: 'government', sector: 'civic', securityLevel: 4,
  proxies: 2, passwordStrength: 3, x: 0, y: 0, owner: 'o', connections: [],
  hacked: false, owned: false, logs: [], recordDb: kind,
});
const corp = (id: string): WorldServer => ({
  id, name: id, ip: '2.2.2.2', type: 'corporate', sector: 'core', securityLevel: 3,
  proxies: 1, passwordStrength: 1, x: 0, y: 0, owner: 'o', connections: [],
  hacked: false, owned: false, logs: [],
});

const pop = IdentityEngine.generate(4242, { size: 220, bankServerIds: ['bank-a'] });

describe('MissionEngine.generateFrameUser', () => {
  const world = [registry('db-criminal', 'criminal'), corp('corp-x')];

  it('names a clean, living innocent + a crime host, with a stable decoy', () => {
    const m = MissionEngine.generateFrameUser({ rating: 30, world, tick: 1, pop });
    expect(m).not.toBeNull();
    const ft = m!.frameTarget!;
    expect(pop.criminal(ft.identityId)!.convictions).toEqual([]); // clean
    expect(pop.civil(ft.identityId)!.deceased).toBe(false); // living
    expect(m!.targetServerId).toBe('corp-x');
    expect(ft.crimeServerId).toBe('corp-x');
    expect(ft.decoyIp).toBe(decoyIpFor(ft.identityId));
  });

  it('returns null without a criminal registry to plant on', () => {
    expect(
      MissionEngine.generateFrameUser({ rating: 30, world: [corp('corp-x')], tick: 1, pop }),
    ).toBeNull();
  });

  it('returns null without a plausible crime host', () => {
    expect(
      MissionEngine.generateFrameUser({
        rating: 30,
        world: [registry('db-criminal', 'criminal')],
        tick: 1,
        pop,
      }),
    ).toBeNull();
  });
});
