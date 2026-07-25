import { describe, it, expect } from 'vitest';
import { IntelEngine } from './IntelEngine';
import type { Population, Identity } from '../types/identity';
import type { CapturedRecord } from '../types/intel';

/** A hand-built population so the assembly test doesn't depend on procgen. */
function makePop(): Population {
  const ivo: Identity = { id: 'id-ivo', name: 'Ivo Vance', isAgent: false, aptitude: 80, wealth: 60, age: 40 };
  const mara: Identity = { id: 'id-mara', name: 'Mara Chen', isAgent: true, handle: 'GHOST_7', aptitude: 55, wealth: 30, age: 33 };
  const byId = new Map<string, Identity>([[ivo.id, ivo], [mara.id, mara]]);
  return {
    identities: [ivo, mara],
    byId,
    civil: (id) => (id === 'id-ivo' ? { identityId: id, ssn: 'CIT-1', dob: '1986-02', marital: 'married', status: 'employed', deceased: false } : undefined),
    criminal: (id) => (id === 'id-ivo' ? { identityId: id, convictions: [{ charge: 'fraud', year: 2019 }] } : undefined),
    academic: () => undefined,
    financial: (id) => (id === 'id-ivo' ? { identityId: id, bankServerId: 'bank-x', balance: 5000, loan: 0, history: [{ direction: 'to', counterpartyId: 'id-mara', amount: 200, tick: 5 }] } : undefined),
    telecom: (id) => (id === 'id-ivo' ? { identityId: id, number: '+41 555 1234', homeCity: 'Zurich', trail: [{ place: 'Zurich', tick: 0 }, { place: 'Berlin', tick: 1 }] } : undefined),
    query: () => [],
  };
}

const cap = (identityId: string, kind: CapturedRecord['kind'], serverId = 'db-civil', tick = 1): CapturedRecord => ({ identityId, kind, serverId, tick });

describe('IntelEngine.dossiersFrom', () => {
  it('assembles one dossier per captured identity, only the kinds seen', () => {
    const pop = makePop();
    const dossiers = IntelEngine.dossiersFrom(
      [cap('id-ivo', 'civil', 'db-civil'), cap('id-ivo', 'criminal', 'db-criminal')],
      pop,
    );
    expect(dossiers).toHaveLength(1);
    const d = dossiers[0]!;
    expect(d.identity.name).toBe('Ivo Vance');
    expect(d.seenKinds.sort()).toEqual(['civil', 'criminal']);
    expect(d.civil).toBeDefined();
    expect(d.criminal).toBeDefined();
    // Not seen → not attached, even though the population has it.
    expect(d.financial).toBeUndefined();
    expect(d.academic).toBeUndefined();
  });

  it('threads the same identity across databases into one dossier with both hosts', () => {
    const pop = makePop();
    const d = IntelEngine.dossiersFrom(
      [cap('id-ivo', 'civil', 'db-civil'), cap('id-ivo', 'financial', 'bank-x')],
      pop,
    )[0]!;
    expect(d.seenKinds.sort()).toEqual(['civil', 'financial']);
    expect(d.hosts.sort()).toEqual(['bank-x', 'db-civil']);
    expect(d.financial?.balance).toBe(5000);
  });

  it('re-derives content live (an edited population reads back edited)', () => {
    const pop = makePop();
    const edited: Population = {
      ...pop,
      civil: (id) => (id === 'id-ivo' ? { identityId: id, ssn: 'CIT-1', dob: '1986-02', marital: 'married', status: 'deceased', deceased: true } : undefined),
    };
    const d = IntelEngine.dossiersFrom([cap('id-ivo', 'civil')], edited)[0]!;
    expect(d.civil?.deceased).toBe(true);
  });

  it('drops a captured identity that no longer exists in the population', () => {
    const pop = makePop();
    const dossiers = IntelEngine.dossiersFrom(
      [cap('id-ivo', 'civil'), cap('id-ghost-gone', 'civil')],
      pop,
    );
    expect(dossiers.map((d) => d.identity.id)).toEqual(['id-ivo']);
  });

  it('surfaces a rival operator handle', () => {
    const d = IntelEngine.dossiersFrom([cap('id-mara', 'civil')], makePop())[0]!;
    expect(d.identity.isAgent).toBe(true);
    expect(d.identity.handle).toBe('GHOST_7');
  });

  it('orders freshest-first by first-seen tick', () => {
    const pop = makePop();
    const dossiers = IntelEngine.dossiersFrom(
      [cap('id-ivo', 'civil', 'db-civil', 1), cap('id-mara', 'civil', 'db-civil', 9)],
      pop,
    );
    expect(dossiers.map((d) => d.identity.id)).toEqual(['id-mara', 'id-ivo']);
  });

  it('attaches a telecom record with its movement trail only when seen', () => {
    const pop = makePop();
    // Not seen → not attached, even though the population has it.
    const withoutTel = IntelEngine.dossiersFrom([cap('id-ivo', 'civil')], pop)[0]!;
    expect(withoutTel.telecom).toBeUndefined();
    // Seen (PULL LOCATION) → attached, re-derived live from the population.
    const d = IntelEngine.dossiersFrom(
      [cap('id-ivo', 'telecom', 'pg-telecom-00')],
      pop,
    )[0]!;
    expect(d.seenKinds).toContain('telecom');
    expect(d.telecom?.homeCity).toBe('Zurich');
    expect(d.telecom?.trail.length).toBeGreaterThan(0);
  });
});
