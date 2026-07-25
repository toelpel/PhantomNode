import { beforeEach, describe, it, expect } from 'vitest';
import { usePlayerStore } from './playerStore';

const player = () => usePlayerStore.getState();

describe('playerStore — captured intel (seen set)', () => {
  beforeEach(() => usePlayerStore.setState({ capturedIntel: [] }));

  it('captures a record read', () => {
    player().captureRecord('id-1', 'civil', 'db-civil', 10);
    expect(player().capturedIntel).toEqual([
      { identityId: 'id-1', kind: 'civil', serverId: 'db-civil', tick: 10 },
    ]);
  });

  it('is idempotent by (identityId, kind) and keeps the first-seen tick/host', () => {
    player().captureRecord('id-1', 'civil', 'db-civil', 10);
    player().captureRecord('id-1', 'civil', 'db-other', 99);
    expect(player().capturedIntel).toHaveLength(1);
    expect(player().capturedIntel[0]).toMatchObject({ serverId: 'db-civil', tick: 10 });
  });

  it('captures different kinds of the same person separately', () => {
    player().captureRecord('id-1', 'civil', 'db-civil', 10);
    player().captureRecord('id-1', 'criminal', 'db-criminal', 11);
    expect(player().capturedIntel.map((r) => r.kind).sort()).toEqual(['civil', 'criminal']);
  });

  it('a new identity clears captured intel', () => {
    player().captureRecord('id-1', 'civil', 'db-civil', 10);
    player().resetAll();
    expect(player().capturedIntel).toEqual([]);
  });

  it('captures a telecom location record (PULL LOCATION), idempotent by kind', () => {
    player().captureRecord('id-9', 'telecom', 'pg-telecom-00', 42);
    player().captureRecord('id-9', 'telecom', 'pg-telecom-01', 99); // same person+kind
    expect(player().capturedIntel).toHaveLength(1);
    expect(player().capturedIntel[0]).toMatchObject({
      identityId: 'id-9',
      kind: 'telecom',
      serverId: 'pg-telecom-00',
      tick: 42,
    });
  });
});

describe('playerStore — captured facts (Cold Approach)', () => {
  beforeEach(() => usePlayerStore.setState({ capturedFacts: [] }));

  it('captures a login fact', () => {
    player().captureFact(
      { serverId: 's', serverName: 'S', kind: 'login', label: 'cred reuse', value: 'r.vaziri : Granite42!' },
      20,
    );
    expect(player().capturedFacts).toEqual([
      { serverId: 's', serverName: 'S', kind: 'login', label: 'cred reuse', value: 'r.vaziri : Granite42!', tick: 20 },
    ]);
  });

  it('is idempotent by (serverId, kind, value)', () => {
    const f = { serverId: 's', serverName: 'S', kind: 'login' as const, label: 'x', value: 'u : p' };
    player().captureFact(f, 1);
    player().captureFact(f, 99);
    expect(player().capturedFacts).toHaveLength(1);
    expect(player().capturedFacts[0]!.tick).toBe(1);
  });

  it('keeps different kinds / values apart', () => {
    player().captureFact({ serverId: 's', serverName: 'S', kind: 'login', label: 'x', value: 'u : p' }, 1);
    player().captureFact({ serverId: 's', serverName: 'S', kind: 'host', label: 'mount', value: 'nas-02.local' }, 2);
    expect(player().capturedFacts.map((f) => f.kind).sort()).toEqual(['host', 'login']);
  });

  it('a new identity clears captured facts', () => {
    player().captureFact({ serverId: 's', serverName: 'S', kind: 'login', label: 'x', value: 'u : p' }, 1);
    player().resetAll();
    expect(player().capturedFacts).toEqual([]);
  });
});
