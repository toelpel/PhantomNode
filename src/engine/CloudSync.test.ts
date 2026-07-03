import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  CloudSync,
  resolveSync,
  type Transport,
  type SavePayload,
  type RemoteMeta,
} from './CloudSync';
import { Persistence, type SlotMeta } from './Persistence';
import { MemoryStorage } from './storage';
import { useGameStore } from '../store/gameStore';
import { usePlayerStore } from '../store/playerStore';

// ── Deterministic fixtures ───────────────────────────────────────────────────

function fixedClock(start = 1000) {
  let t = start;
  return () => (t += 1);
}
function seqIds(prefix = 'id') {
  let n = 0;
  return () => `${prefix}-${++n}`;
}
function seqCodes() {
  let n = 0;
  return () => `PHNT-TEST-${String(++n).padStart(4, '0')}`;
}

/** In-memory transport backed by a Map — the CloudSync analogue of MemoryStorage. */
class FakeTransport implements Transport {
  store = new Map<string, SavePayload>();
  failGet = false;
  failPut = false;

  async getSave(code: string): Promise<
    | { status: 'ok'; payload: SavePayload }
    | { status: 'not-found' }
    | { status: 'error'; message: string }
  > {
    if (this.failGet) return { status: 'error', message: 'boom' };
    const payload = this.store.get(code);
    return payload ? { status: 'ok', payload } : { status: 'not-found' };
  }

  async putSave(code: string, payload: SavePayload) {
    if (this.failPut) return { status: 'error' as const, message: 'boom' };
    this.store.set(code, payload);
    return { status: 'ok' as const };
  }
}

function seedStores(
  over: { tick?: number; credits?: number; rating?: number } = {},
) {
  useGameStore.setState({
    clock: { tick: over.tick ?? 4321, speed: 1, paused: false },
    credits: over.credits ?? 12345,
  });
  usePlayerStore.setState({ rating: over.rating ?? 7, faction: 'helix' });
}

let transport: FakeTransport;

beforeEach(() => {
  Persistence.configure({
    storage: new MemoryStorage(),
    now: fixedClock(),
    newId: seqIds(),
  });
  transport = new FakeTransport();
  CloudSync.configure({ transport, newCode: seqCodes(), enabled: true });
  seedStores();
});

afterAll(() => {
  Persistence.resetDeps();
  CloudSync.resetDeps();
});

// ── resolveSync (pure) ────────────────────────────────────────────────────────

function meta(updatedAt: number): SlotMeta {
  return {
    id: 's',
    name: 'S',
    createdAt: 0,
    updatedAt,
    tick: 0,
    dayCount: 1,
    credits: 0,
    rating: 0,
    faction: 'neutral',
  };
}
function remote(updatedAt: number): RemoteMeta {
  return { updatedAt, tick: 0, credits: 0, rating: 0, faction: 'neutral', name: 'R' };
}

describe('resolveSync', () => {
  it('returns in-sync when nothing exists anywhere', () => {
    expect(resolveSync(null, null)).toBe('in-sync');
  });
  it('returns no-local when only a remote save exists', () => {
    expect(resolveSync(null, remote(5))).toBe('no-local');
  });
  it('returns no-remote when only a local slot exists', () => {
    expect(resolveSync(meta(5), null)).toBe('no-remote');
  });
  it('returns pull-newer when the remote is newer', () => {
    expect(resolveSync(meta(5), remote(9))).toBe('pull-newer');
  });
  it('returns local-newer when the local slot is newer', () => {
    expect(resolveSync(meta(9), remote(5))).toBe('local-newer');
  });
  it('returns in-sync on equal timestamps', () => {
    expect(resolveSync(meta(7), remote(7))).toBe('in-sync');
  });
});

// ── push ──────────────────────────────────────────────────────────────────────

describe('CloudSync.push', () => {
  it('writes the exact exportSlot blob plus metadata under the code', async () => {
    const id = Persistence.createSlot('Home');
    const res = await CloudSync.push(id, 'PHNT-AAAA-BBBB');
    expect(res.status).toBe('ok');

    const stored = transport.store.get('PHNT-AAAA-BBBB');
    expect(stored).toBeDefined();
    expect(stored!.blob).toBe(Persistence.exportSlot(id));
    // Metadata mirrors the slot manifest so a peer can reason without the blob.
    const slot = Persistence.listSlots().find((s) => s.id === id)!;
    expect(stored!.credits).toBe(slot.credits);
    expect(stored!.rating).toBe(slot.rating);
    expect(stored!.faction).toBe(slot.faction);
    expect(stored!.updatedAt).toBe(slot.updatedAt);
  });

  it('updates rather than duplicates when pushing the same code twice', async () => {
    const id = Persistence.createSlot('Home');
    await CloudSync.push(id, 'PHNT-AAAA-BBBB');
    await CloudSync.push(id, 'PHNT-AAAA-BBBB');
    expect(transport.store.size).toBe(1);
  });

  it('errors with no-slot when the slot does not exist', async () => {
    const res = await CloudSync.push('missing', 'PHNT-AAAA-BBBB');
    expect(res).toEqual({ status: 'error', reason: 'no-slot' });
  });

  it('surfaces a transport failure without throwing', async () => {
    const id = Persistence.createSlot('Home');
    transport.failPut = true;
    const res = await CloudSync.push(id, 'PHNT-AAAA-BBBB');
    expect(res.status).toBe('error');
    expect(res).toMatchObject({ reason: 'transport' });
  });

  it('reports disabled when cloud sync is off', async () => {
    CloudSync.configure({ enabled: false });
    const id = Persistence.createSlot('Home');
    const res = await CloudSync.push(id, 'PHNT-AAAA-BBBB');
    expect(res).toEqual({ status: 'error', reason: 'disabled' });
  });
});

// ── pull ────────────────────────────────────────────────────────────────────

describe('CloudSync.pull', () => {
  it('imports a pushed save into a new active local slot', async () => {
    const id = Persistence.createSlot('Home');
    await CloudSync.push(id, 'PHNT-AAAA-BBBB');

    const before = Persistence.listSlots().length;
    const res = await CloudSync.pull('PHNT-AAAA-BBBB');
    expect(res.status).toBe('ok');
    if (res.status !== 'ok') return;
    expect(Persistence.listSlots().length).toBe(before + 1);
    expect(res.meta.name).toContain('Cloud');
    expect(Persistence.getActiveSlotId()).toBe(res.slotId);
  });

  it('returns not-found for an unknown code without throwing', async () => {
    const res = await CloudSync.pull('PHNT-NOPE-0000');
    expect(res).toEqual({ status: 'not-found' });
  });

  it('surfaces a transport failure without throwing', async () => {
    transport.failGet = true;
    const res = await CloudSync.pull('PHNT-AAAA-BBBB');
    expect(res.status).toBe('error');
    expect(res).toMatchObject({ reason: 'transport' });
  });
});

// ── peek ────────────────────────────────────────────────────────────────────

describe('CloudSync.peek', () => {
  it('returns remote metadata without the blob', async () => {
    const id = Persistence.createSlot('Home');
    await CloudSync.push(id, 'PHNT-AAAA-BBBB');
    const res = await CloudSync.peek('PHNT-AAAA-BBBB');
    expect(res.status).toBe('ok');
    if (res.status !== 'ok') return;
    expect(res.meta).not.toHaveProperty('blob');
    expect(res.meta.credits).toBe(12345);
  });

  it('returns not-found for an unknown code', async () => {
    expect(await CloudSync.peek('PHNT-NOPE-0000')).toEqual({ status: 'not-found' });
  });
});

// ── round-trip across the store seam ──────────────────────────────────────────

describe('CloudSync round-trip', () => {
  it('restores pushed store state after the local stores are mutated', async () => {
    seedStores({ tick: 999, credits: 55555, rating: 12 });
    const id = Persistence.createSlot('Origin');
    await CloudSync.push(id, 'PHNT-AAAA-BBBB');

    // Diverge the live stores, then pull the cloud copy back over them.
    seedStores({ tick: 1, credits: 1, rating: 1 });
    const res = await CloudSync.pull('PHNT-AAAA-BBBB');
    expect(res.status).toBe('ok');

    expect(useGameStore.getState().credits).toBe(55555);
    expect(useGameStore.getState().clock.tick).toBe(999);
    expect(usePlayerStore.getState().rating).toBe(12);
  });
});
