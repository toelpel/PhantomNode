import { describe, it, expect } from 'vitest';
import {
  ArchetypeEngine,
  ARCHETYPE_PROFILES,
  ARCHETYPE_RECON,
  type ServerArchetype,
} from './ArchetypeEngine';
import type { ServerType } from '../types/network';

const ALL_TYPES: ServerType[] = [
  'gateway',
  'isp',
  'academic',
  'corporate',
  'bank',
  'government',
  'darknet',
  'cloud',
  'iot',
  'exchange',
  'mesh',
];

const ALL_ARCHETYPES: ServerArchetype[] = [
  'fortress',
  'maze',
  'watched',
  'legacy',
  'adaptive',
];

describe('ArchetypeEngine.resolve', () => {
  it('derives a valid default archetype for every server type', () => {
    for (const type of ALL_TYPES) {
      const a = ArchetypeEngine.resolve({ type });
      expect(ALL_ARCHETYPES).toContain(a);
    }
  });

  it('maps the landmark types to their intended default', () => {
    expect(ArchetypeEngine.resolve({ type: 'bank' })).toBe('fortress');
    expect(ArchetypeEngine.resolve({ type: 'government' })).toBe('fortress');
    expect(ArchetypeEngine.resolve({ type: 'corporate' })).toBe('maze');
    expect(ArchetypeEngine.resolve({ type: 'mesh' })).toBe('maze');
    expect(ArchetypeEngine.resolve({ type: 'iot' })).toBe('maze');
    expect(ArchetypeEngine.resolve({ type: 'academic' })).toBe('watched');
    expect(ArchetypeEngine.resolve({ type: 'isp' })).toBe('legacy');
    expect(ArchetypeEngine.resolve({ type: 'cloud' })).toBe('adaptive');
    expect(ArchetypeEngine.resolve({ type: 'exchange' })).toBe('adaptive');
  });

  it('lets an explicit archetype override the type default (save-compat + A5)', () => {
    // A bank is a Fortress by default; an explicit assignment wins.
    expect(ArchetypeEngine.resolve({ type: 'bank', archetype: 'legacy' })).toBe('legacy');
    expect(ArchetypeEngine.resolve({ type: 'isp', archetype: 'adaptive' })).toBe('adaptive');
  });

  it('resolves a server with no archetype field (old save) without throwing', () => {
    // Simulates a persisted WorldServer from before the field existed.
    const legacyServer = { type: 'corporate' as ServerType };
    expect(() => ArchetypeEngine.resolve(legacyServer)).not.toThrow();
    expect(ArchetypeEngine.profileFor(legacyServer).archetype).toBeDefined();
  });

  it('tilts the telecom sector to watched regardless of type', () => {
    // A carrier is a corporate box (would default to maze) but its business
    // makes it a watched target — the sector tilt drives the default.
    expect(ArchetypeEngine.resolve({ type: 'corporate' })).toBe('maze');
    expect(ArchetypeEngine.resolve({ type: 'corporate', sector: 'telecom' })).toBe('watched');
  });

  it('keeps sector-tilt subordinate to an explicit archetype', () => {
    expect(
      ArchetypeEngine.resolve({ type: 'corporate', sector: 'telecom', archetype: 'fortress' }),
    ).toBe('fortress');
  });

  it('leaves an untilted sector on its type default', () => {
    // finance is not in the tilt map — a finance corporate stays a maze.
    expect(ArchetypeEngine.resolve({ type: 'corporate', sector: 'finance' })).toBe('maze');
  });

  it('tilts the identity (SSO) sector to a fortress crown-jewel', () => {
    // A cloud IdP would default to adaptive; its business makes it a fortress.
    expect(ArchetypeEngine.resolve({ type: 'cloud' })).toBe('adaptive');
    expect(ArchetypeEngine.resolve({ type: 'cloud', sector: 'identity' })).toBe('fortress');
  });
});

describe('ArchetypeEngine.profileFor', () => {
  it('returns the tuning profile for the resolved archetype', () => {
    expect(ArchetypeEngine.profileFor({ type: 'bank' })).toBe(ARCHETYPE_PROFILES.fortress);
    expect(ArchetypeEngine.profileFor({ type: 'corporate' })).toBe(ARCHETYPE_PROFILES.maze);
    expect(
      ArchetypeEngine.profileFor({ type: 'corporate', archetype: 'adaptive' }),
    ).toBe(ARCHETYPE_PROFILES.adaptive);
  });

  it('gives every archetype a complete, well-formed profile', () => {
    for (const a of ALL_ARCHETYPES) {
      const p = ARCHETYPE_PROFILES[a];
      expect(p.archetype).toBe(a);
      expect(typeof p.hasSentinel).toBe('boolean');
      expect(p.sentinelStartBias).toBeGreaterThanOrEqual(0);
      expect(p.phishWariness).toBeGreaterThanOrEqual(0);
      expect(p.phishWariness).toBeLessThanOrEqual(1);
      expect(['cash', 'info']).toContain(p.yieldType);
    }
  });
});

describe('archetype personalities (A1 levers)', () => {
  it('only Fortress and Adaptive field a Sentinel', () => {
    expect(ARCHETYPE_PROFILES.fortress.hasSentinel).toBe(true);
    expect(ARCHETYPE_PROFILES.adaptive.hasSentinel).toBe(true);
    expect(ARCHETYPE_PROFILES.maze.hasSentinel).toBe(false);
    expect(ARCHETYPE_PROFILES.watched.hasSentinel).toBe(false);
    expect(ARCHETYPE_PROFILES.legacy.hasSentinel).toBe(false);
  });

  it('Adaptive boots hotter than Fortress', () => {
    expect(ARCHETYPE_PROFILES.adaptive.sentinelStartBias).toBeGreaterThan(
      ARCHETYPE_PROFILES.fortress.sentinelStartBias,
    );
  });

  it('Legacy is the info-yielding archetype (feeds the Investigation Board)', () => {
    expect(ARCHETYPE_PROFILES.legacy.yieldType).toBe('info');
    expect(ARCHETYPE_PROFILES.fortress.yieldType).toBe('cash');
  });

  it('Maze is the one that opens into a LAN (consumed in A2)', () => {
    expect(ARCHETYPE_PROFILES.maze.hasLan).toBe(true);
    expect(ARCHETYPE_PROFILES.fortress.hasLan).toBe(false);
  });

  it('Fortress pays more cash than baseline, Legacy pays less (A5 tuning)', () => {
    expect(ARCHETYPE_PROFILES.fortress.cashMultiplier).toBeGreaterThan(1);
    expect(ARCHETYPE_PROFILES.legacy.cashMultiplier).toBeLessThan(1);
    expect(ARCHETYPE_PROFILES.fortress.cashMultiplier).toBeGreaterThan(
      ARCHETYPE_PROFILES.legacy.cashMultiplier,
    );
    expect(ARCHETYPE_PROFILES.maze.cashMultiplier).toBe(1);
  });
});

describe('ArchetypeEngine.reconLine (A4 legibility)', () => {
  it('gives every archetype a non-empty recon line', () => {
    for (const a of ALL_ARCHETYPES) {
      expect(ARCHETYPE_RECON[a]).toBeTruthy();
      expect(ARCHETYPE_RECON[a].length).toBeGreaterThan(0);
    }
  });

  it('resolves a server to its archetype recon line', () => {
    expect(ArchetypeEngine.reconLine({ type: 'bank' })).toBe(ARCHETYPE_RECON.fortress);
    expect(ArchetypeEngine.reconLine({ type: 'corporate' })).toBe(ARCHETYPE_RECON.maze);
    expect(
      ArchetypeEngine.reconLine({ type: 'corporate', archetype: 'adaptive' }),
    ).toBe(ARCHETYPE_RECON.adaptive);
  });
});

describe('ArchetypeEngine.reconConfidence (C2 uncertain intel)', () => {
  it('a weak scanner alone reads low', () => {
    expect(ArchetypeEngine.reconConfidence({ scannerLevel: 1 })).toBe('low');
    expect(ArchetypeEngine.reconConfidence({ scannerLevel: 2 })).toBe('low');
  });
  it('a decent scanner reaches medium but not high on its own', () => {
    expect(ArchetypeEngine.reconConfidence({ scannerLevel: 3 })).toBe('medium');
    expect(ArchetypeEngine.reconConfidence({ scannerLevel: 5 })).toBe('medium');
  });
  it('an investment (phish / breach / stolen map) is what buys high confidence', () => {
    expect(ArchetypeEngine.reconConfidence({ scannerLevel: 5, phished: true })).toBe('high');
    expect(ArchetypeEngine.reconConfidence({ scannerLevel: 3, breached: true })).toBe('high');
    expect(ArchetypeEngine.reconConfidence({ scannerLevel: 1, breached: true })).toBe('medium');
    expect(ArchetypeEngine.reconConfidence({ scannerLevel: 1, hasStolenMap: true })).toBe('medium');
  });
});

describe('ArchetypeEngine.reconLineAt (C2 graded reveal)', () => {
  it('high confidence reveals the full actionable archetype line', () => {
    expect(ArchetypeEngine.reconLineAt({ type: 'bank' }, 'high')).toBe(ARCHETYPE_RECON.fortress);
  });
  it('medium names the archetype but hedged', () => {
    const line = ArchetypeEngine.reconLineAt({ type: 'bank' }, 'medium');
    expect(line).toContain('fortress');
    expect(line).toMatch(/unconfirmed/i);
    expect(line).not.toBe(ARCHETYPE_RECON.fortress);
  });
  it('low reveals nothing and points at how to sharpen it', () => {
    const line = ArchetypeEngine.reconLineAt({ type: 'bank' }, 'low');
    expect(line).not.toContain('fortress');
    expect(line).toMatch(/scan|phish|breach/i);
  });
});
