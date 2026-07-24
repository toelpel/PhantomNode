import { describe, it, expect } from 'vitest';
import { MissionEngine } from './MissionEngine';
import { IdentityEngine } from './IdentityEngine';
import type { WorldServer } from '../types/network';
import type { RecordKind } from '../types/identity';

/**
 * Record-edit contracts are identity-graph-driven: every one must name a subject
 * who actually satisfies the verb's precondition, targeting the matching
 * registry — so the job always makes sense.
 */

const registry = (id: string, kind: RecordKind): WorldServer => ({
  id,
  name: id,
  ip: '1.1.1.1',
  type: kind === 'academic' ? 'academic' : 'government',
  sector: 'civic',
  securityLevel: 4,
  proxies: 2,
  passwordStrength: 3,
  x: 0,
  y: 0,
  owner: 'o',
  connections: [],
  hacked: false,
  owned: false,
  logs: [],
  recordDb: kind,
});

const world = [
  registry('db-civil', 'civil'),
  registry('db-criminal', 'criminal'),
  registry('db-academic', 'academic'),
];
const pop = IdentityEngine.generate(2025, { size: 220, bankServerIds: ['bank-a'] });

describe('MissionEngine.generateRecordEdit', () => {
  it('always names a subject that satisfies the verb, on the right registry', () => {
    for (let i = 0; i < 60; i++) {
      const m = MissionEngine.generateRecordEdit({ rating: 20, world, tick: 100 + i, pop });
      expect(m, `iter ${i}`).not.toBeNull();
      const re = m!.recordEdit!;
      expect(re.identityId).toBeTruthy();
      switch (m!.type) {
        case 'clear_record':
          expect(pop.criminal(re.identityId)!.convictions.length).toBeGreaterThan(0);
          expect(re.registryServerId).toBe('db-criminal');
          break;
        case 'boost_transcript': {
          const a = pop.academic(re.identityId)!;
          expect(a.hasDegree).toBe(true);
          expect(a.degreeClass).not.toBe('1st');
          expect(re.registryServerId).toBe('db-academic');
          break;
        }
        case 'mark_deceased':
          expect(pop.civil(re.identityId)!.deceased).toBe(false);
          expect(re.registryServerId).toBe('db-civil');
          break;
        case 'resurrect':
          expect(pop.civil(re.identityId)!.deceased).toBe(true);
          expect(re.registryServerId).toBe('db-civil');
          break;
        default:
          throw new Error(`unexpected verb ${m!.type}`);
      }
      expect(m!.targetServerId).toBe(re.registryServerId);
    }
  });

  it('returns null when no registry is in the world', () => {
    expect(MissionEngine.generateRecordEdit({ rating: 20, world: [], tick: 1, pop })).toBeNull();
  });
});
