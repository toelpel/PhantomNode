import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { FileSystemEngine, setWorldSeed } from './FileSystemEngine';
import { setIdentityWorld, getPopulation } from './IdentityEngine';
import { WORLD_SERVERS } from '../data/servers';

/**
 * Slice 3: the global-database hosts surface the population's records through
 * the ordinary content path, the same person is reachable from all of them, and
 * records never leak into the steal_file target pool (M1 unchanged).
 */

const SEED = 24680;
const BANK_IDS = WORLD_SERVERS.filter((s) => s.type === 'bank').map((s) => s.id);
const srv = (id: string) => WORLD_SERVERS.find((s) => s.id === id)!;

beforeEach(() => {
  setIdentityWorld(SEED, { size: 120, bankServerIds: BANK_IDS });
  setWorldSeed(SEED);
  FileSystemEngine.clearCache();
});
afterEach(() => {
  setIdentityWorld(0, {});
  setWorldSeed(0);
  FileSystemEngine.clearCache();
});

describe('FileSystemEngine — records surfaced on database hosts', () => {
  it('the civil / criminal / academic registries each surface the whole population', () => {
    const total = getPopulation().identities.length;
    for (const [id, kind] of [
      ['db-civil', 'civil'],
      ['db-criminal', 'criminal'],
      ['db-academic', 'academic'],
    ] as const) {
      const recs = FileSystemEngine.filesFor(srv(id)).filter((f) => f.recordKind === kind);
      expect(recs.length, id).toBe(total);
      expect(recs.every((f) => f.identityId && !f.subject)).toBe(true);
    }
  });

  it('a bank surfaces the financial records of its own account-holders, keeping its loot', () => {
    const bank = srv(BANK_IDS[0]!);
    const files = FileSystemEngine.filesFor(bank);
    const recs = files.filter((f) => f.recordKind === 'financial');
    expect(recs.length).toBeGreaterThan(0);
    const pop = getPopulation();
    for (const f of recs) {
      expect(pop.financial(f.identityId!)!.bankServerId).toBe(bank.id);
    }
    // The bank still holds its subject-bearing loot files.
    expect(files.some((f) => f.subject)).toBe(true);
  });

  it('the same identity is reachable from civil, criminal, academic and its bank', () => {
    const pop = getPopulation();
    const person = pop.identities[5]!;
    const rec = (serverId: string, kind: string) =>
      FileSystemEngine.filesFor(srv(serverId)).find(
        (f) => f.identityId === person.id && f.recordKind === kind,
      );
    expect(rec('db-civil', 'civil')).toBeDefined();
    expect(rec('db-criminal', 'criminal')).toBeDefined();
    expect(rec('db-academic', 'academic')).toBeDefined();
    const bankId = pop.financial(person.id)!.bankServerId;
    expect(
      FileSystemEngine.filesFor(srv(bankId)).find((f) => f.identityId === person.id),
    ).toBeDefined();
  });

  it('a deceased person reads deceased on their civil record file', () => {
    const pop = getPopulation();
    const dead = pop.query('status = deceased')[0];
    expect(dead).toBeDefined();
    const file = FileSystemEngine.filesFor(srv('db-civil')).find(
      (f) => f.identityId === dead!.id,
    )!;
    expect(file.contents).toContain('DECEASED');
  });

  it('record files never become a steal_file target (M1 unchanged)', () => {
    // A registry host holds only records → no subject-bearing target file.
    expect(FileSystemEngine.targetFileFor(srv('db-civil'), 'x')).toBeUndefined();
    // An ordinary corporate host still yields a subject-bearing target.
    expect(FileSystemEngine.targetFileFor(srv('corp-helix'), 'x')?.subject).toBeTruthy();
  });
});

describe('FileSystemEngine — LLM-authored record prose (slice 5)', () => {
  it('falls back to the structured record when the pool has no body', () => {
    // Default pool is empty for record_* bases → no preamble, structured render.
    const recs = FileSystemEngine.recordFilesFor(srv('db-civil'), 'civil', {});
    expect(recs.length).toBeGreaterThan(0);
    for (const f of recs.slice(0, 5)) {
      expect(f.contents).toContain('CIVIL REGISTRY RECORD');
      expect(f.contents).not.toContain('{{'); // no un-substituted placeholder
    }
  });

  it('dresses the record with an authored body when the pool has one', () => {
    const pop = getPopulation();
    const person = pop.identities[0]!;
    const recs = FileSystemEngine.recordFilesFor(srv('db-civil'), 'civil', {
      government: [
        {
          templateBase: 'record_civil',
          body: 'DOSSIER — flagged for review of {{SUBJECT}}.',
          hash: 'test',
        },
      ],
    });
    const file = recs.find((f) => f.identityId === person.id)!;
    // Authored preamble is present, {{SUBJECT}} substituted to the real name,
    // and the structured fields still follow beneath it.
    expect(file.contents).toContain(`review of ${person.name}`);
    expect(file.contents).toContain('CIVIL REGISTRY RECORD');
    expect(file.contents).not.toContain('{{');
  });
});
