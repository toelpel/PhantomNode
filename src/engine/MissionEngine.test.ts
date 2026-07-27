import { describe, it, expect } from 'vitest';
import { MissionEngine } from './MissionEngine';
import { WORLD_SERVERS } from '../data/servers';
import { RIVAL_MIN_SECURITY } from './RivalEngine';
import type { Mission, MissionType } from '../types/game';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Sector } from '../types/sector';

function makeServer(overrides: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 'srv-1',
    name: 'Test Node',
    ip: '10.0.0.1',
    type: 'corporate',
    sector: 'finance' as Sector,
    securityLevel: 1 as SecurityLevel,
    proxies: 1,
    passwordStrength: 1,
    logs: [],
    x: 0,
    y: 0,
    owner: 'ACME Corp',
    connections: [],
    hacked: false,
    owned: false,
    ...overrides,
  };
}

function makeMission(overrides: Partial<Mission> = {}): Mission {
  return {
    id: 'm-1',
    title: 'Test',
    employer: 'Broker',
    description: '',
    targetServerId: 'srv-1',
    type: 'steal_file',
    reward: 1000,
    reputationGain: 4,
    securityLevel: 1 as SecurityLevel,
    deadline: null,
    completed: false,
    failed: false,
    accepted: false,
    faction: 'independent',
    ...overrides,
  };
}

describe('MissionEngine.tierForRating', () => {
  // Pins the formula floor(rating/8)+1 (clamped 1..5) that the docstring documents.
  it('follows the floor(rating/8)+1 curve, clamped to 1..5', () => {
    expect(MissionEngine.tierForRating(0)).toBe(1);
    expect(MissionEngine.tierForRating(7)).toBe(1);
    expect(MissionEngine.tierForRating(8)).toBe(2);
    expect(MissionEngine.tierForRating(16)).toBe(3);
    expect(MissionEngine.tierForRating(40)).toBe(5);
    expect(MissionEngine.tierForRating(999)).toBe(5);
  });
});

describe('MissionEngine.getSpeedBonus', () => {
  it('rewards fast completions and tapers off', () => {
    expect(MissionEngine.getSpeedBonus(49)).toBe(1.5);
    expect(MissionEngine.getSpeedBonus(50)).toBe(1.2);
    expect(MissionEngine.getSpeedBonus(99)).toBe(1.2);
    expect(MissionEngine.getSpeedBonus(100)).toBe(1.0);
  });
});

describe('MissionEngine.getRequiredAction', () => {
  it('maps every mission type to an action label', () => {
    const types: MissionType[] = [
      'steal_file',
      'delete_record',
      'plant_evidence',
      'bank_transfer',
      'sabotage',
      'trace_hacker',
      'phish',
      'lan_infil',
    ];
    for (const t of types) {
      expect(MissionEngine.getRequiredAction(t)).toBeTruthy();
    }
    expect(MissionEngine.getRequiredAction('bank_transfer')).toBe('TRANSFER FUNDS');
  });
});

describe('MissionEngine phish/lan_infil mission types', () => {
  it('produce a news headline naming the owner', () => {
    const owner = 'Meridian Biotech';
    const server = { owner } as unknown as Parameters<
      typeof MissionEngine.generateNewsHeadline
    >[1];
    expect(MissionEngine.generateNewsHeadline('phish', server)).toContain(owner);
    expect(MissionEngine.generateNewsHeadline('lan_infil', server)).toContain(owner);
  });

  it('never generates lan_infil on a non-Maze target (no LAN)', () => {
    // A Fortress (bank) in a sector whose whitelist offers lan_infil must still
    // never yield it — a Fortress doesn't open into a LAN, whatever its security.
    for (let i = 0; i < 40; i++) {
      const m = MissionEngine.generateProcgen({
        rating: 40, // tier 5 → a sec-4 target is in range
        world: [makeServer({ id: 'ft', type: 'bank', sector: 'finance', securityLevel: 4 })],
        excludeIds: new Set(),
        tick: 100 + i,
      });
      expect(m).not.toBeNull();
      expect(m?.type).not.toBe('lan_infil');
    }
  });

  it('can generate lan_infil on a Maze target regardless of security', () => {
    // corporate = Maze → opens into a LAN even at low security, so over many
    // draws from a core-sector Maze (whitelist includes lan_infil) it appears.
    const types = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const m = MissionEngine.generateProcgen({
        rating: 8, // tier 2 → a sec-2 target is in range
        world: [makeServer({ id: 'mz', type: 'corporate', sector: 'core', securityLevel: 2 })],
        excludeIds: new Set(),
        tick: 500 + i,
      });
      if (m) types.add(m.type);
    }
    expect(types.has('lan_infil')).toBe(true);
  });
});

describe('MissionEngine.getAvailableMissions', () => {
  it('hides completed and failed missions', () => {
    const missions = [
      makeMission({ id: 'a', completed: true }),
      makeMission({ id: 'b', failed: true }),
      makeMission({ id: 'c' }),
    ];
    const available = MissionEngine.getAvailableMissions(missions, 5);
    expect(available.map((m) => m.id)).toEqual(['c']);
  });

  it('gates missions above the player tier', () => {
    const missions = [
      makeMission({ id: 'easy', securityLevel: 1 }),
      makeMission({ id: 'hard', securityLevel: 5 }),
    ];
    // rating 0 → tier 1: only the tier-1 mission shows.
    expect(MissionEngine.getAvailableMissions(missions, 0).map((m) => m.id)).toEqual([
      'easy',
    ]);
  });

  it('gates the S1 finale behind rating >= 50 AND a chosen faction', () => {
    const missions = [makeMission({ id: 'm-S1-finale', securityLevel: 5 })];
    expect(MissionEngine.getAvailableMissions(missions, 50, false)).toHaveLength(0);
    expect(MissionEngine.getAvailableMissions(missions, 49, true)).toHaveLength(0);
    expect(MissionEngine.getAvailableMissions(missions, 50, true)).toHaveLength(1);
  });
});

describe('MissionEngine.generateProcgen', () => {
  it('returns null when no server matches the tier window', () => {
    const result = MissionEngine.generateProcgen({
      rating: 5,
      world: [makeServer({ type: 'gateway' })], // gateway is always excluded
      excludeIds: new Set(),
      tick: 100,
    });
    expect(result).toBeNull();
  });

  it('produces a valid, on-theme contract for the sole candidate', () => {
    const target = makeServer({ id: 'fin-1', sector: 'finance', securityLevel: 1 });
    const mission = MissionEngine.generateProcgen({
      rating: 5,
      world: [target],
      excludeIds: new Set(),
      tick: 200,
    });
    expect(mission).not.toBeNull();
    expect(mission!.targetServerId).toBe('fin-1');
    expect(mission!.reward).toBeGreaterThan(0);
    expect(mission!.reputationGain).toBeGreaterThanOrEqual(2);
    // rating < 10 → always independent
    expect(mission!.faction).toBe('independent');
    // finance whitelist (includes phish since S4; lan_infil is valid too now
    // that a corporate finance node is a Maze and opens into a LAN).
    expect([
      'steal_file',
      'bank_transfer',
      'plant_evidence',
      'delete_record',
      'phish',
      'lan_infil',
    ]).toContain(mission!.type);
  });

  it('scales cash by archetype — Fortress pays more than Legacy at equal security', () => {
    // Same security level, opposite archetypes (via explicit override) → the
    // Fortress reward outpays the Legacy one. Averaged over many draws to wash
    // out the random and per-type reward terms.
    const N = 200;
    const avg = (archetypeType: 'fortress' | 'legacy') => {
      let sum = 0;
      for (let i = 0; i < N; i++) {
        const m = MissionEngine.generateProcgen({
          rating: 20, // tier 3 → window [2,3] includes a sec-3 target
          world: [
            makeServer({
              id: 'x',
              type: 'corporate',
              sector: 'core',
              securityLevel: 3,
              archetype: archetypeType,
            }),
          ],
          excludeIds: new Set(),
          tick: 1000 + i,
        });
        sum += m!.reward;
      }
      return sum / N;
    };
    expect(avg('fortress')).toBeGreaterThan(avg('legacy'));
  });

  it('respects excludeIds', () => {
    const target = makeServer({ id: 'fin-1', securityLevel: 1 });
    const mission = MissionEngine.generateProcgen({
      rating: 5,
      world: [target],
      excludeIds: new Set(['fin-1']),
      tick: 300,
    });
    expect(mission).toBeNull();
  });
});

describe('MissionEngine.generateNewsHeadline', () => {
  it('names the target owner in the headline', () => {
    const server = makeServer({ owner: 'Zenith Bank' });
    const headline = MissionEngine.generateNewsHeadline('bank_transfer', server);
    expect(headline).toContain('Zenith Bank');
  });

  it('falls back gracefully when the target is unknown', () => {
    const headline = MissionEngine.generateNewsHeadline('steal_file', undefined);
    expect(headline).toContain('unknown target');
  });
});

describe('MissionEngine.generateProcgen — contested marking', () => {
  it('marks a share of generated contracts, and not all of them', () => {
    let contested = 0;
    let total = 0;
    for (let tick = 0; tick < 300; tick += 7) {
      const m = MissionEngine.generateProcgen({
        rating: 40,
        world: WORLD_SERVERS,
        excludeIds: new Set(),
        tick,
      });
      if (!m) continue;
      total += 1;
      if (m.contested) contested += 1;
    }
    expect(total).toBeGreaterThan(10);
    expect(contested).toBeGreaterThan(0);
    expect(contested).toBeLessThan(total);
  });

  it('never marks a target too soft to draw a rival at all', () => {
    for (let tick = 0; tick < 400; tick += 3) {
      const m = MissionEngine.generateProcgen({
        rating: 4,
        world: WORLD_SERVERS,
        excludeIds: new Set(),
        tick,
      });
      if (m?.contested) expect(m.securityLevel).toBeGreaterThanOrEqual(RIVAL_MIN_SECURITY);
    }
  });
});
