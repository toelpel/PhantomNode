import { describe, it, expect } from 'vitest';
import { LootForge } from './LootForge';
import type { ServerFile } from '../types/filesystem';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Sector } from '../types/sector';

function makeServer(over: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 'srv-loot',
    name: 'Loot Node',
    ip: '10.9.9.9',
    type: 'corporate',
    sector: 'finance' as Sector,
    securityLevel: 3 as SecurityLevel,
    proxies: 1,
    passwordStrength: 1,
    logs: [],
    x: 0,
    y: 0,
    owner: 'ACME',
    connections: [],
    hacked: false,
    owned: false,
    ...over,
  };
}

const file: ServerFile = {
  name: 'employee_records_4821.db',
  sizeKb: 128,
  kind: 'file',
  contents: 'roster\nsubject of record: Mara Vance',
  saleValue: 900,
  subject: 'Mara Vance',
};

describe('LootForge.fromFile', () => {
  it('records the exact source file so delivery can validate it', () => {
    const asset = LootForge.fromFile({
      server: makeServer(),
      file,
      tick: 100,
      missionType: 'steal_file',
      missionId: 'm-1',
    });
    expect(asset.sourceFileName).toBe(file.name);
    expect(asset.filename).toBe(file.name);
    expect(asset.contents).toBe(file.contents);
  });

  it('derives the asset kind from the verb, not the file', () => {
    const wipe = LootForge.fromFile({
      server: makeServer(),
      file,
      tick: 101,
      missionType: 'delete_record',
      missionId: 'm-2',
    });
    expect(wipe.kind).toBe('record_wipe');

    const dossier = LootForge.fromFile({
      server: makeServer(),
      file,
      tick: 102,
      missionType: 'trace_hacker',
      missionId: 'm-3',
    });
    expect(dossier.kind).toBe('trace');
  });

  it('falls back to the file kind for a freelance grab (no mission type)', () => {
    const asset = LootForge.fromFile({
      server: makeServer(),
      file,
      tick: 103,
      missionType: null,
      missionId: null,
    });
    expect(asset.kind).toBe('file');
  });

  it('carries the file resale value when the leak is fresh', () => {
    const asset = LootForge.fromFile({
      server: makeServer(),
      file,
      tick: 104,
      missionType: null,
      missionId: null,
    });
    expect(asset.saleValue).toBe(file.saleValue);
    expect(asset.flooded).toBeUndefined();
  });

  it('is worthless and flagged when the file was already exfiltrated', () => {
    const asset = LootForge.fromFile({
      server: makeServer(),
      file,
      tick: 105,
      missionType: null,
      missionId: null,
      flooded: true,
    });
    expect(asset.saleValue).toBe(0);
    expect(asset.flooded).toBe(true);
    // Still a real file record so it can satisfy a contract the first time.
    expect(asset.sourceFileName).toBe(file.name);
  });
});

import type { StolenAsset } from '../types/loot';

const asset = (over: Partial<StolenAsset> = {}): StolenAsset => ({
  id: 'a1',
  kind: 'file',
  filename: 'netmap_export.db',
  sourceServerId: 'srv',
  sourceServerName: 'S',
  acquiredTick: 0,
  contents: '',
  saleValue: 100,
  sold: false,
  fromMissionType: 'steal_file',
  ...over,
});

describe('LootForge.unlockFor (D1 data-as-key)', () => {
  it('a file off an infra host reveals a hidden neighbour', () => {
    const server = makeServer({ type: 'isp', connections: ['nbr', 'far'] });
    const u = LootForge.unlockFor(asset(), server, new Set(['far'])); // far already known
    expect(u).not.toBeNull();
    expect(u!.kind).toBe('reveal');
    expect(u!.targetId).toBe('nbr'); // prefers the still-hidden connection
  });

  it('a file off a non-infra org yields a credential for a partner (D2)', () => {
    const server = makeServer({ type: 'corporate', connections: ['nbr'] });
    const u = LootForge.unlockFor(asset(), server);
    expect(u).not.toBeNull();
    expect(u!.kind).toBe('credential');
    expect(u!.targetId).toBe('nbr');
  });

  it('a credential dump prefers a partner you can already reach', () => {
    const server = makeServer({ type: 'bank', connections: ['hidden', 'known'] });
    const u = LootForge.unlockFor(asset(), server, new Set(['known']));
    expect(u!.kind).toBe('credential');
    expect(u!.targetId).toBe('known');
  });

  it('returns null for a host with no connections', () => {
    expect(
      LootForge.unlockFor(asset(), makeServer({ type: 'corporate', connections: [] })),
    ).toBeNull();
  });

  it('returns null for a non-file asset', () => {
    const server = makeServer({ type: 'isp', connections: ['nbr'] });
    expect(LootForge.unlockFor(asset({ kind: 'record_wipe' }), server)).toBeNull();
  });

  it('returns null once the asset is spent', () => {
    const server = makeServer({ type: 'isp', connections: ['nbr'] });
    expect(LootForge.unlockFor(asset({ sold: true }), server)).toBeNull();
    expect(LootForge.unlockFor(asset({ used: true }), server)).toBeNull();
    expect(LootForge.unlockFor(asset({ delivered: true }), server)).toBeNull();
    expect(LootForge.unlockFor(asset({ flooded: true }), server)).toBeNull();
  });

  it('is deterministic per asset id', () => {
    const server = makeServer({ type: 'darknet', connections: ['a', 'b', 'c'] });
    expect(LootForge.unlockFor(asset({ id: 'z' }), server)!.targetId).toBe(
      LootForge.unlockFor(asset({ id: 'z' }), server)!.targetId,
    );
  });
});

describe('LootForge.assetLane (Vault shelves)', () => {
  const asset = (over: Partial<import('../types/loot').StolenAsset> = {}) =>
    ({
      id: 'a1',
      kind: 'file',
      filename: 'x.db',
      sourceServerId: 'srv-loot',
      sourceServerName: 'Loot Node',
      acquiredTick: 0,
      contents: '...',
      saleValue: 500,
      sold: false,
      fromMissionType: null,
      ...over,
    }) as import('../types/loot').StolenAsset;

  it('precedence is contract > recon > sell', () => {
    // Ordinary sellable data.
    expect(
      LootForge.assetLane(asset(), { wantedByContract: false, hasNonCashUse: false }),
    ).toBe('sell');
    // A non-cash use makes it recon.
    expect(
      LootForge.assetLane(asset(), { wantedByContract: false, hasNonCashUse: true }),
    ).toBe('recon');
    // A contract wanting it wins over everything.
    expect(
      LootForge.assetLane(asset(), { wantedByContract: true, hasNonCashUse: true }),
    ).toBe('contract');
    expect(
      LootForge.assetLane(asset(), { wantedByContract: true, hasNonCashUse: false }),
    ).toBe('contract');
  });

  it('a cold_dump reads as recon via its structural use', () => {
    // (the Vault computes hasNonCashUse = kind==='cold_dump' || structuralUnlock)
    expect(
      LootForge.assetLane(asset({ kind: 'cold_dump' }), {
        wantedByContract: false,
        hasNonCashUse: true,
      }),
    ).toBe('recon');
  });

  it('structuralUnlock survives a spent flag (so used recon stays recon)', () => {
    const server = makeServer({ type: 'isp', connections: ['nbr'] });
    const used = asset({ used: true });
    // unlockFor nulls out once spent; structuralUnlock does not.
    expect(LootForge.unlockFor(used, server)).toBeNull();
    expect(LootForge.structuralUnlock(used, server)).not.toBeNull();
  });
});
