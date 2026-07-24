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
});
