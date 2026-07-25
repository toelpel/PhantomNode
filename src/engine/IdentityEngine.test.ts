import { describe, it, expect, afterEach } from 'vitest';
import {
  IdentityEngine,
  setIdentityWorld,
  setRecordMutations,
  getPopulation,
  ownerIdentityFor,
} from './IdentityEngine';

/**
 * The identity graph is the foundation the whole Uplink-deepening initiative
 * stands on, so its invariants are load-bearing: determinism (save the seed, not
 * the output), internally-consistent dossiers, paired money trails, cross-DB
 * reachability, and a query DSL that always selects a sensible subject.
 */

const bigPop = (seed: number) =>
  IdentityEngine.generate(seed, { size: 200, bankServerIds: ['bank-a', 'bank-b'] });

describe('IdentityEngine — determinism', () => {
  it('same seed rebuilds an identical population and records', () => {
    const a = IdentityEngine.generate(777, { size: 60 });
    const b = IdentityEngine.generate(777, { size: 60 });
    expect(a.identities).toEqual(b.identities);
    for (const person of a.identities) {
      expect(a.civil(person.id)).toEqual(b.civil(person.id));
      expect(a.criminal(person.id)).toEqual(b.criminal(person.id));
      expect(a.academic(person.id)).toEqual(b.academic(person.id));
      expect(a.financial(person.id)).toEqual(b.financial(person.id));
      expect(a.telecom(person.id)).toEqual(b.telecom(person.id));
    }
  });

  it('a different seed yields a different population', () => {
    const a = IdentityEngine.generate(1, { size: 60 });
    const b = IdentityEngine.generate(2, { size: 60 });
    expect(a.identities.map((p) => p.name)).not.toEqual(b.identities.map((p) => p.name));
  });

  it('derives a coherent telecom record with a non-empty, home-anchored trail', () => {
    const pop = IdentityEngine.generate(99, { size: 60 });
    const p = pop.identities[0]!;
    const tel = pop.telecom(p.id)!;
    expect(tel.identityId).toBe(p.id);
    expect(tel.number).toMatch(/^\+\d+/);
    expect(tel.trail.length).toBeGreaterThan(0);
    // The trail is anchored to the home city — at least one ping is home.
    expect(tel.trail.some((ping) => ping.place === tel.homeCity)).toBe(true);
    // Different people get different trails/numbers.
    const other = pop.telecom(pop.identities[1]!.id)!;
    expect(other.number).not.toBe(tel.number);
  });
});

describe('IdentityEngine — internally-consistent dossiers', () => {
  it('aptitude monotonically drives academic quality among degree-holders', () => {
    const pop = bigPop(42);
    const holders = pop.identities
      .filter((p) => pop.academic(p.id)!.hasDegree)
      .sort((x, y) => x.aptitude - y.aptitude);
    expect(holders.length).toBeGreaterThan(0);
    // Class value 1 = 1st (best) .. 4 = 3rd. As aptitude rises, the class value
    // must never get worse (larger).
    for (let i = 1; i < holders.length; i++) {
      const prev = IdentityEngine.degreeClassValue(holders[i - 1]!.aptitude);
      const cur = IdentityEngine.degreeClassValue(holders[i]!.aptitude);
      expect(cur).toBeLessThanOrEqual(prev);
    }
  });

  it('a deceased civil record reads deceased consistently', () => {
    const pop = bigPop(42);
    const dead = pop.query('status = deceased');
    expect(dead.length).toBeGreaterThan(0);
    for (const person of dead) {
      const civil = pop.civil(person.id)!;
      expect(civil.deceased).toBe(true);
      expect(civil.status).toBe('deceased');
      // Their other records still exist — identity-erasure edits (slice 2 PRDs)
      // act on a real, reachable dossier.
      expect(pop.criminal(person.id)).toBeDefined();
      expect(pop.financial(person.id)).toBeDefined();
    }
  });
});

describe('IdentityEngine — back-dated transaction history', () => {
  it('every transfer is paired and references a real identity', () => {
    const pop = bigPop(99);
    let checked = 0;
    for (const payer of pop.identities) {
      for (const tx of pop.financial(payer.id)!.history) {
        expect(pop.byId.has(tx.counterpartyId)).toBe(true);
        if (tx.direction !== 'to') continue;
        const other = pop.financial(tx.counterpartyId)!;
        const mate = other.history.find(
          (h) =>
            h.direction === 'from' &&
            h.counterpartyId === payer.id &&
            h.amount === tx.amount &&
            h.tick === tx.tick,
        );
        expect(mate, `unpaired transfer from ${payer.id}`).toBeDefined();
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('IdentityEngine — cross-DB reachability', () => {
  it('an identity resolved from any record kind is the same identity', () => {
    const pop = bigPop(7);
    const person = pop.identities[10]!;
    expect(pop.civil(person.id)!.identityId).toBe(person.id);
    expect(pop.criminal(person.id)!.identityId).toBe(person.id);
    expect(pop.academic(person.id)!.identityId).toBe(person.id);
    expect(pop.financial(person.id)!.identityId).toBe(person.id);
    expect(pop.byId.get(person.id)).toBe(person);
  });

  it('financial records attach to the configured bank servers', () => {
    const pop = bigPop(7);
    for (const person of pop.identities) {
      expect(['bank-a', 'bank-b']).toContain(pop.financial(person.id)!.bankServerId);
    }
  });
});

describe('IdentityEngine — the query DSL', () => {
  it('selects only matching identities for the predicates missions use', () => {
    const pop = bigPop(2026);

    const convicted = pop.query('convictions ! None');
    expect(convicted.length).toBeGreaterThan(0);
    for (const p of convicted) expect(pop.criminal(p.id)!.convictions.length).not.toBe(0);

    const clean = pop.query('convictions = None');
    expect(clean.length).toBeGreaterThan(0);
    for (const p of clean) expect(pop.criminal(p.id)!.convictions.length).toBe(0);

    // Uplink's canonical "has a degree but not a first".
    const notFirst = pop.query('degree = 1 ; degreeClass ! 1');
    expect(notFirst.length).toBeGreaterThan(0);
    for (const p of notFirst) {
      const rec = pop.academic(p.id)!;
      expect(rec.hasDegree).toBe(true);
      expect(rec.degreeClass).not.toBe('1st');
    }

    const wealthy = pop.query('wealth - 60');
    expect(wealthy.length).toBeGreaterThan(0);
    for (const p of wealthy) expect(p.wealth).toBeGreaterThanOrEqual(60);
  });

  it('rejects a malformed clause rather than silently matching nothing', () => {
    const pop = bigPop(1);
    expect(() => pop.query('this is not a clause')).toThrow();
  });
});

describe('IdentityEngine — the live world snapshot', () => {
  afterEach(() => {
    // Leave the deterministic seed-0 world behind for every other suite.
    setIdentityWorld(0, {});
  });

  it('rebuilds the population when the seed changes and is stable when it does not', () => {
    setIdentityWorld(1, { size: 40 });
    const a = getPopulation();
    expect(getPopulation()).toBe(a); // same signature → cached, not rebuilt

    setIdentityWorld(2, { size: 40 });
    const b = getPopulation();
    expect(b).not.toBe(a);
    expect(b.identities.map((p) => p.name)).not.toEqual(a.identities.map((p) => p.name));

    setIdentityWorld(1, { size: 40 });
    expect(getPopulation().identities.map((p) => p.name)).toEqual(
      a.identities.map((p) => p.name),
    );
  });

  it('resolves a host owner to a real identity present in the graph', () => {
    setIdentityWorld(123, { size: 80, bankServerIds: ['bank-x'] });
    const owner = ownerIdentityFor('corp-helix');
    expect(owner).toBeDefined();
    const pop = getPopulation();
    expect(pop.byId.has(owner!.id)).toBe(true);
    // The owner is a real person, reachable across every record database.
    expect(pop.civil(owner!.id)).toBeDefined();
    expect(pop.criminal(owner!.id)).toBeDefined();
    expect(pop.academic(owner!.id)).toBeDefined();
    expect(pop.financial(owner!.id)).toBeDefined();
  });

  it('maps a host to a stable owner for a given seed, and remaps on reseed', () => {
    setIdentityWorld(500, { size: 80 });
    const first = ownerIdentityFor('bank-helios')!.id;
    setIdentityWorld(501, { size: 80 });
    const other = ownerIdentityFor('bank-helios')!.id;
    setIdentityWorld(500, { size: 80 });
    expect(ownerIdentityFor('bank-helios')!.id).toBe(first);
    // A different world tends to put a different person behind the same host.
    expect(other).not.toBe(first);
  });
});

describe('IdentityEngine — the record mutation overlay', () => {
  afterEach(() => {
    setRecordMutations({});
    setIdentityWorld(0, {});
  });

  it('applies an edit and reads it back from the records', () => {
    setIdentityWorld(55, { size: 120 });
    const living = getPopulation().identities.find(
      (p) => !getPopulation().civil(p.id)!.deceased,
    )!;
    setRecordMutations({ [living.id]: { 'civil.deceased': 1 } });
    const civ = getPopulation().civil(living.id)!;
    expect(civ.deceased).toBe(true);
    expect(civ.status).toBe('deceased');
    // …and the query reflects it.
    expect(getPopulation().query('status = deceased').some((p) => p.id === living.id)).toBe(
      true,
    );
  });

  it('clears convictions and boosts a degree through the overlay', () => {
    setIdentityWorld(56, { size: 160 });
    const pop = getPopulation();
    const convicted = pop.query('convictions ! None')[0]!;
    const noDegree = pop.query('degree = None')[0]!;
    setRecordMutations({
      [convicted.id]: { 'criminal.cleared': 1 },
      [noDegree.id]: { 'academic.degreeClass': '1st' },
    });
    expect(getPopulation().criminal(convicted.id)!.convictions).toEqual([]);
    const acad = getPopulation().academic(noDegree.id)!;
    expect(acad.hasDegree).toBe(true);
    expect(acad.degreeClass).toBe('1st');
  });

  it('does not mutate the base record — clearing the overlay reverts', () => {
    setIdentityWorld(57, { size: 120 });
    const convicted = getPopulation().query('convictions ! None')[0]!;
    const before = getPopulation().criminal(convicted.id)!.convictions.length;
    setRecordMutations({ [convicted.id]: { 'criminal.cleared': 1 } });
    expect(getPopulation().criminal(convicted.id)!.convictions).toEqual([]);
    setRecordMutations({});
    expect(getPopulation().criminal(convicted.id)!.convictions.length).toBe(before);
  });

  it('a reseed drops the old world; a stale overlay cannot bleed into it', () => {
    setIdentityWorld(1, { size: 60 });
    const idA = getPopulation().identities[0]!.id;
    setRecordMutations({ [idA]: { 'civil.deceased': 1 } });
    setIdentityWorld(2, { size: 60 });
    // Fresh people, different ids — the seed-1 edit simply doesn't match.
    expect(getPopulation().byId.has(idA)).toBe(false);
  });
});
