import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { Persistence } from './Persistence';
import { MemoryStorage } from './storage';
import { useGameStore } from '../store/gameStore';
import { useFinanceStore } from '../store/financeStore';
import { usePlayerStore } from '../store/playerStore';
import { ColdEngine as ColdEngineForTest } from './ColdEngine';
import { useNetworkStore } from '../store/networkStore';
import { useUIStore } from '../store/uiStore';
import { useNemesisStore } from '../store/nemesisStore';
import { useCheatStore } from '../store/cheatStore';
import { useEggStore } from '../store/eggStore';
import { getWorldSeed } from './FileSystemEngine';
import { getPopulation } from './IdentityEngine';
import { usePlotStore } from '../store/plotStore';
import { ObituaryEngine } from './ObituaryEngine';

// ── Deterministic fixtures ───────────────────────────────────────────────────

const LEGACY_KEY = 'phantomnode_save_v1';
const MANIFEST_KEY = 'phantomnode_manifest_v2';

/** Monotonic clock so createdAt/updatedAt are predictable. */
function fixedClock(start = 1000) {
  let t = start;
  return () => (t += 1);
}

/** Sequential id source so slot ids are predictable and collision-free. */
function seqIds(prefix = 'id') {
  let n = 0;
  return () => `${prefix}-${++n}`;
}

function useMemory(overrides: { now?: () => number; newId?: () => string } = {}) {
  const storage = new MemoryStorage();
  Persistence.configure({
    storage,
    now: overrides.now ?? fixedClock(),
    newId: overrides.newId ?? seqIds(),
  });
  return storage;
}

/** Set the live stores to a known state so snapshots are deterministic. */
function seedStores(over: {
  tick?: number;
  credits?: number;
  rating?: number;
  faction?: 'neutral' | 'helix' | 'vance';
} = {}) {
  useGameStore.setState({
    clock: { tick: over.tick ?? 4321, speed: 1, paused: false },
    credits: over.credits ?? 12345,
  });
  usePlayerStore.setState({
    rating: over.rating ?? 7,
    faction: over.faction ?? 'helix',
  });
}

/** The live in-memory storage for the current test — some cases poke the raw blob. */
let storage: MemoryStorage;

beforeEach(() => {
  storage = useMemory();
  seedStores();
});

afterAll(() => {
  Persistence.resetDeps();
});

// ── Slot CRUD + metadata ─────────────────────────────────────────────────────

describe('slot CRUD + metadata', () => {
  it('creates a slot with metadata derived from the current stores', () => {
    seedStores({ tick: 2880, credits: 999, rating: 3, faction: 'vance' });
    const id = Persistence.createSlot('First Run');
    const slots = Persistence.listSlots();
    expect(slots).toHaveLength(1);
    const meta = slots[0];
    expect(meta.id).toBe(id);
    expect(meta.name).toBe('First Run');
    expect(meta.tick).toBe(2880);
    expect(meta.dayCount).toBe(2); // floor(2880 / 1440)
    expect(meta.credits).toBe(999);
    expect(meta.rating).toBe(3);
    expect(meta.faction).toBe('vance');
    expect(meta.createdAt).toBeLessThanOrEqual(meta.updatedAt);
    expect(Persistence.getActiveSlotId()).toBe(id);
  });

  it('dayCount floors to a minimum of 1', () => {
    seedStores({ tick: 0 });
    Persistence.createSlot('Fresh');
    expect(Persistence.listSlots()[0].dayCount).toBe(1);
  });

  it('renames and deletes slots, updating the active pointer', () => {
    const a = Persistence.createSlot('Alpha');
    const b = Persistence.createSlot('Beta');
    expect(Persistence.getActiveSlotId()).toBe(b);

    expect(Persistence.renameSlot(a, 'Alpha Prime')).toBe(true);
    expect(Persistence.listSlots().find((s) => s.id === a)?.name).toBe('Alpha Prime');

    // Delete the active slot → pointer falls back to a surviving slot.
    expect(Persistence.deleteSlot(b)).toBe(true);
    expect(Persistence.listSlots()).toHaveLength(1);
    expect(Persistence.getActiveSlotId()).toBe(a);

    // Deleting the last slot leaves no active pointer.
    expect(Persistence.deleteSlot(a)).toBe(true);
    expect(Persistence.listSlots()).toHaveLength(0);
    expect(Persistence.getActiveSlotId()).toBeNull();
    expect(Persistence.hasAnySave()).toBe(false);
  });

  it('rename/delete on unknown slot returns false', () => {
    expect(Persistence.renameSlot('nope', 'x')).toBe(false);
    expect(Persistence.deleteSlot('nope')).toBe(false);
  });

  it('updates updatedAt + metadata on save without touching createdAt', () => {
    seedStores({ credits: 100 });
    const id = Persistence.createSlot('Run');
    const created = Persistence.listSlots()[0];

    // Advance game state and save again into the same slot.
    seedStores({ credits: 500, rating: 9, tick: 5000 });
    expect(Persistence.save(id)).toBe(true);

    const after = Persistence.listSlots()[0];
    expect(after.id).toBe(id);
    expect(after.createdAt).toBe(created.createdAt);
    expect(after.updatedAt).toBeGreaterThan(created.updatedAt);
    expect(after.credits).toBe(500);
    expect(after.rating).toBe(9);
    expect(after.tick).toBe(5000);
  });
});

// ── save/load round-trip ─────────────────────────────────────────────────────

describe('save/load round-trip fidelity', () => {
  it('restores game/player/network state', () => {
    useGameStore.setState({
      clock: { tick: 777, speed: 2, paused: false },
      credits: 8888,
      windowPrefs: { terminal: { x: 640, y: 360, width: 900, height: 500 } },
    });
    usePlayerStore.setState({ rating: 42, faction: 'vance', heat: 33, totalHacks: 5 });
    useNetworkStore.setState({ discoveredServerIds: ['gateway', 'bank-x'] });

    const id = Persistence.createSlot('Snapshot');

    // Mutate live state, then load the slot back.
    useGameStore.setState({ clock: { tick: 0, speed: 1, paused: true }, credits: 0, windowPrefs: {} });
    usePlayerStore.setState({ rating: 0, faction: 'neutral', heat: 0, totalHacks: 0 });
    useNetworkStore.setState({ discoveredServerIds: [] });

    expect(Persistence.load(id)).toBe(true);

    expect(useGameStore.getState().credits).toBe(8888);
    expect(useGameStore.getState().clock.tick).toBe(777);
    expect(useGameStore.getState().booted).toBe(true);
    expect(usePlayerStore.getState().rating).toBe(42);
    expect(usePlayerStore.getState().faction).toBe('vance');
    expect(usePlayerStore.getState().heat).toBe(33);
    expect(usePlayerStore.getState().totalHacks).toBe(5);
    expect(useNetworkStore.getState().discoveredServerIds).toEqual(['gateway', 'bank-x']);
    // Remembered window geometry survives the reload (per game).
    expect(useGameStore.getState().windowPrefs.terminal).toEqual({
      x: 640,
      y: 360,
      width: 900,
      height: 500,
    });
    // Session/route always reset on load.
    expect(useNetworkStore.getState().session).toBeNull();
    expect(useNetworkStore.getState().selectedRoute).toEqual([]);
  });

  it('restores synergy-sector state (federation token, blackout, scanner boost)', () => {
    usePlayerStore.setState({
      credentials: [
        { serverId: 'tenant-a', quality: 1, rotatesAtTick: 500, federationSourceId: 'idp-x' },
      ],
    });
    useNetworkStore.setState({
      blackouts: { 'corp-vance': 400 },
      scannerBoost: { untilTick: 600, bonus: 2 },
    });

    const id = Persistence.createSlot('Synergy');

    usePlayerStore.setState({ credentials: [] });
    useNetworkStore.setState({ blackouts: {}, scannerBoost: null });

    expect(Persistence.load(id)).toBe(true);

    const cred = usePlayerStore.getState().credentialFor('tenant-a');
    expect(cred?.federationSourceId).toBe('idp-x');
    expect(useNetworkStore.getState().blackouts['corp-vance']).toBe(400);
    expect(useNetworkStore.getState().scannerBoost).toEqual({ untilTick: 600, bonus: 2 });
  });

  it('load(missing) returns false', () => {
    expect(Persistence.load('ghost')).toBe(false);
  });

  it('carries the hand-arranged NetMap layout across a save/load', () => {
    useNetworkStore.setState({ layout: { gateway: { x: 120, y: -40 } } });
    const id = Persistence.createSlot('Arranged');

    useNetworkStore.setState({ layout: {} });
    expect(Persistence.load(id)).toBe(true);
    expect(useNetworkStore.getState().layout).toEqual({
      gateway: { x: 120, y: -40 },
    });
  });

  it("carries GHOST_7's memory — route wear, hostility and the story ladder", () => {
    useNemesisStore.setState({
      hopHistogram: { 'isp-alpha': 4 },
      linkHistogram: { 'gateway|isp-alpha': 4 },
      observedHacks: 7,
      hostility: 42,
      contacted: true,
      mockedAt7: true,
    });
    const id = Persistence.createSlot('Haunted');

    useNemesisStore.getState().reset();
    expect(Persistence.load(id)).toBe(true);

    const n = useNemesisStore.getState();
    expect(n.hopHistogram).toEqual({ 'isp-alpha': 4 });
    expect(n.linkHistogram).toEqual({ 'gateway|isp-alpha': 4 });
    expect(n.observedHacks).toBe(7);
    expect(n.hostility).toBe(42);
    // Ladder flags are one-way story progression — beats must not re-fire.
    expect(n.contacted).toBe(true);
    expect(n.mockedAt7).toBe(true);
    expect(n.retaliated).toBe(false);
  });

  it('a pre-nemesis save loads a clean slate, not the outgoing run’s grudge', () => {
    useNemesisStore.getState().reset();
    const id = Persistence.createSlot('Old save');
    // Simulate the blob predating nemesis persistence.
    const raw = JSON.parse(storage.getItem(`phantomnode_slot_v2_${id}`)!);
    delete raw.nemesis;
    storage.setItem(`phantomnode_slot_v2_${id}`, JSON.stringify(raw));

    useNemesisStore.setState({ hostility: 90, contacted: true });
    expect(Persistence.load(id)).toBe(true);
    expect(useNemesisStore.getState().hostility).toBe(0);
    expect(useNemesisStore.getState().contacted).toBe(false);
  });

  it('carries the shell collection and the sudo counter', () => {
    useEggStore.setState({ foundEggIds: ['degauss', 'sl'], sudoCount: 2 });
    const id = Persistence.createSlot('Typist');

    useEggStore.getState().reset();
    expect(Persistence.load(id)).toBe(true);
    expect(useEggStore.getState().foundEggIds).toEqual(['degauss', 'sl']);
    // Persisted because the third `sudo` is answered by somebody other than
    // root, and that beat must not re-fire on every reload.
    expect(useEggStore.getState().sudoCount).toBe(2);
  });

  it('carries an address egg, which is recorded no differently from a word', () => {
    // The address channel is a second way to FIND an egg, not a second kind of
    // egg — one collection, one record, one round-trip.
    useEggStore.setState({ foundEggIds: ['ping', 'ping-public-dns'], sudoCount: 0 });
    const id = Persistence.createSlot('Dialer');

    useEggStore.getState().reset();
    expect(Persistence.load(id)).toBe(true);
    expect(useEggStore.getState().foundEggIds).toEqual(['ping', 'ping-public-dns']);
  });

  it('loads a pre-egg save with an empty collection rather than throwing', () => {
    useEggStore.getState().reset();
    const id = Persistence.createSlot('Old save');
    const raw = JSON.parse(storage.getItem(`phantomnode_slot_v2_${id}`)!);
    delete raw.eggs;
    storage.setItem(`phantomnode_slot_v2_${id}`, JSON.stringify(raw));

    // A run that predates the feature has not found anything, and a collection
    // handed over rather than played for is not a collection.
    useEggStore.setState({ foundEggIds: ['degauss'], sudoCount: 5 });
    expect(Persistence.load(id)).toBe(true);
    expect(useEggStore.getState().foundEggIds).toEqual([]);
    expect(useEggStore.getState().sudoCount).toBe(0);
  });

  it('carries the elbereth ward across a save', () => {
    useNemesisStore.setState({ wardActive: true });
    const id = Persistence.createSlot('Warded');

    useNemesisStore.setState({ wardActive: false });
    expect(Persistence.load(id)).toBe(true);
    expect(useNemesisStore.getState().wardActive).toBe(true);
  });

  it('loads a pre-layout save with the stock arrangement', () => {
    useNetworkStore.setState({ layout: {} });
    const id = Persistence.createSlot('Old save');
    // Simulate a blob written before the layout field existed.
    useNetworkStore.setState({ layout: { gateway: { x: 9, y: 9 } } });

    expect(Persistence.load(id)).toBe(true);
    expect(useNetworkStore.getState().layout).toEqual({});
  });

  it('carries the sound card and the record collection', () => {
    usePlayerStore.setState({
      hardware: { ...usePlayerStore.getState().hardware, soundcard: 3 },
      unlockedTrackIds: ['phantom-carrier', 'she-is-a-histogram'],
    });
    const id = Persistence.createSlot('Collector');

    usePlayerStore.setState({
      hardware: { ...usePlayerStore.getState().hardware, soundcard: 0 },
      unlockedTrackIds: [],
    });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().hardware.soundcard).toBe(3);
    expect(usePlayerStore.getState().unlockedTrackIds).toEqual([
      'phantom-carrier',
      'she-is-a-histogram',
    ]);
  });

  it('loads a pre-soundcard save onto the stock board with an empty collection', () => {
    const id = Persistence.createSlot('Old save');
    // Simulate a blob written before the sound card and collection existed.
    const raw = JSON.parse(storage.getItem(`phantomnode_slot_v2_${id}`)!);
    delete raw.player.hardware.soundcard;
    delete raw.player.unlockedTrackIds;
    storage.setItem(`phantomnode_slot_v2_${id}`, JSON.stringify(raw));

    usePlayerStore.setState({
      hardware: { ...usePlayerStore.getState().hardware, soundcard: 4 },
      unlockedTrackIds: ['hex-bloom'],
    });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().hardware.soundcard).toBe(0);
    expect(usePlayerStore.getState().unlockedTrackIds).toEqual([]);
  });

  it('carries an unfinished cold approach — evidence and noise both', () => {
    // An image is regenerated from (server id, world seed), so only the
    // player's standing against it is written. Losing it on reload would throw
    // away an afternoon of enumeration.
    usePlayerStore.setState({
      coldImages: [
        { serverId: 'corp-vantage', acquiredTick: 120, found: ['l0', 'l1'], noise: 27 },
      ],
    });
    const id = Persistence.createSlot('Mid-enumeration');

    usePlayerStore.setState({ coldImages: [] });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().coldImages).toEqual([
      { serverId: 'corp-vantage', acquiredTick: 120, found: ['l0', 'l1'], noise: 27 },
    ]);
  });

  it('carries a banked exploit door and clears it on a new-part save gap', () => {
    usePlayerStore.setState({
      coldPayouts: [
        { serverId: 'corp-vantage', kind: 'proxy', quality: 1, rotatesAtTick: 9999 },
      ],
    });
    const id = Persistence.createSlot('Has a foldout');
    usePlayerStore.setState({ coldPayouts: [] });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().coldPayouts).toEqual([
      { serverId: 'corp-vantage', kind: 'proxy', quality: 1, rotatesAtTick: 9999 },
    ]);
  });

  it('loads a pre-part-2 save with no exploit doors held', () => {
    const id = Persistence.createSlot('Old save');
    const raw = JSON.parse(storage.getItem(`phantomnode_slot_v2_${id}`)!);
    delete raw.player.coldPayouts;
    storage.setItem(`phantomnode_slot_v2_${id}`, JSON.stringify(raw));
    usePlayerStore.setState({
      coldPayouts: [{ serverId: 'x', kind: 'file', quality: 1 }],
    });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().coldPayouts).toEqual([]);
  });

  it('carries shell aliases, and loads a pre-shell save with none', () => {
    usePlayerStore.setState({ shellAliases: { hit: 'bounce add isp-alpha; connect' } });
    const id = Persistence.createSlot('Has aliases');
    usePlayerStore.setState({ shellAliases: {} });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().shellAliases).toEqual({
      hit: 'bounce add isp-alpha; connect',
    });
    // A save written before the field loads as no aliases.
    const raw = JSON.parse(storage.getItem(`phantomnode_slot_v2_${id}`)!);
    delete raw.player.shellAliases;
    storage.setItem(`phantomnode_slot_v2_${id}`, JSON.stringify(raw));
    usePlayerStore.setState({ shellAliases: { stale: 'x' } });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().shellAliases).toEqual({});
  });

  it('carries a capture completeness, and loads a pre-part-3 image as full', () => {
    usePlayerStore.setState({
      coldImages: [
        { serverId: 'corp-vantage', acquiredTick: 5, found: [], noise: 0, completeness: 0.45 },
      ],
    });
    const id = Persistence.createSlot('Partial capture');
    usePlayerStore.setState({ coldImages: [] });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().coldImages[0]!.completeness).toBe(0.45);

    // A pre-part-3 image (no completeness field) must read as a full disk, so
    // its whole chain stays reachable exactly as it was before this change.
    const raw = JSON.parse(storage.getItem(`phantomnode_slot_v2_${id}`)!);
    delete raw.player.coldImages[0].completeness;
    storage.setItem(`phantomnode_slot_v2_${id}`, JSON.stringify(raw));
    expect(Persistence.load(id)).toBe(true);
    const img = ColdEngineForTest.imageFor(
      { id: 'corp-vantage', type: 'corporate', securityLevel: 3 } as never,
      0,
    );
    const view = ColdEngineForTest.capturedView(
      img,
      usePlayerStore.getState().coldImages[0]!.completeness ?? 1,
    );
    expect(view.capturedDepth).toBe(img.chain.length);
  });

  it('carries a reconstruction in flight, and loads a pre-part-3 save with none', () => {
    usePlayerStore.setState({
      coldJobs: [{ serverId: 'corp-vantage', startTick: 10, doneTick: 55, completeness: 0.6 }],
    });
    const id = Persistence.createSlot('Job in flight');
    usePlayerStore.setState({ coldJobs: [] });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().coldJobs).toEqual([
      { serverId: 'corp-vantage', startTick: 10, doneTick: 55, completeness: 0.6 },
    ]);

    const raw = JSON.parse(storage.getItem(`phantomnode_slot_v2_${id}`)!);
    delete raw.player.coldJobs;
    storage.setItem(`phantomnode_slot_v2_${id}`, JSON.stringify(raw));
    usePlayerStore.setState({
      coldJobs: [{ serverId: 'x', startTick: 0, doneTick: 1, completeness: 1 }],
    });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().coldJobs).toEqual([]);
  });

  it('carries captured intel, and loads a pre-Intel save empty', () => {
    usePlayerStore.setState({
      capturedIntel: [{ identityId: 'id-x', kind: 'civil', serverId: 'db-civil', tick: 5 }],
    });
    const id = Persistence.createSlot('Has intel');
    usePlayerStore.setState({ capturedIntel: [] });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().capturedIntel).toEqual([
      { identityId: 'id-x', kind: 'civil', serverId: 'db-civil', tick: 5 },
    ]);

    // Cold Approach facts ride the same round-trip.
    usePlayerStore.setState({
      capturedFacts: [{ serverId: 's', serverName: 'S', kind: 'login', label: 'x', value: 'u : p', tick: 3 }],
    });
    const idF = Persistence.createSlot('Has facts');
    usePlayerStore.setState({ capturedFacts: [] });
    expect(Persistence.load(idF)).toBe(true);
    expect(usePlayerStore.getState().capturedFacts).toHaveLength(1);

    const raw = JSON.parse(storage.getItem(`phantomnode_slot_v2_${id}`)!);
    delete raw.player.capturedIntel;
    storage.setItem(`phantomnode_slot_v2_${id}`, JSON.stringify(raw));
    usePlayerStore.setState({
      capturedIntel: [{ identityId: 'y', kind: 'civil', serverId: 's', tick: 0 }],
    });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().capturedIntel).toEqual([]);
  });

  it('loads a pre-cold-approach save with no images held', () => {
    const id = Persistence.createSlot('Old save');
    const raw = JSON.parse(storage.getItem(`phantomnode_slot_v2_${id}`)!);
    delete raw.player.coldImages;
    storage.setItem(`phantomnode_slot_v2_${id}`, JSON.stringify(raw));

    usePlayerStore.setState({
      coldImages: [{ serverId: 'stale', acquiredTick: 0, found: [], noise: 0 }],
    });
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().coldImages).toEqual([]);
  });
});

// ── active-slot targeting ────────────────────────────────────────────────────

describe('active-slot targeting', () => {
  it('save() with no arg targets the active slot', () => {
    const a = Persistence.createSlot('A');
    seedStores({ credits: 1 });
    Persistence.save(); // targets active (a)
    Persistence.setActiveSlotId(a);

    seedStores({ credits: 2 });
    Persistence.save();
    expect(Persistence.listSlots().find((s) => s.id === a)?.credits).toBe(2);
  });

  it('save() with no active slot creates one', () => {
    expect(Persistence.hasAnySave()).toBe(false);
    expect(Persistence.save()).toBe(true);
    expect(Persistence.listSlots()).toHaveLength(1);
    expect(Persistence.getActiveSlotId()).not.toBeNull();
  });

  it('load() with no arg loads the active slot', () => {
    seedStores({ credits: 4242 });
    Persistence.createSlot('Active');
    useGameStore.setState({ credits: 0 });
    expect(Persistence.load()).toBe(true);
    expect(useGameStore.getState().credits).toBe(4242);
  });

  it('setActiveSlotId ignores unknown ids', () => {
    const a = Persistence.createSlot('A');
    Persistence.setActiveSlotId('bogus');
    expect(Persistence.getActiveSlotId()).toBe(a);
  });
});

// ── migration ────────────────────────────────────────────────────────────────

describe('legacy v1 migration', () => {
  function writeLegacy(storage: MemoryStorage, tick = 1440, credits = 500) {
    const legacy = {
      v: 1,
      game: {
        clock: { tick, speed: 1, paused: false },
        credits,
        missions: [],
        activeMission: null,
        news: [],
        mail: [],
      },
      player: {
        hardware: { cpuSlots: 1, cpuLevel: 1, ramGb: 1, modemSpeed: 1 },
        software: [],
        rating: 5,
        faction: 'helix',
        completedMissions: [],
        stocks: [],
        vault: [],
        totalHacks: 2,
        totalTraceEscapes: 1,
        achievements: [],
      },
      network: { servers: [], discoveredServerIds: ['gateway'] },
    };
    storage.setItem(LEGACY_KEY, JSON.stringify(legacy));
  }

  it('imports a legacy save as one active "Recovered Session" slot', () => {
    const storage = useMemory();
    writeLegacy(storage, 2880, 750);

    const slots = Persistence.listSlots(); // triggers migration
    expect(slots).toHaveLength(1);
    expect(slots[0].name).toBe('Recovered Session');
    expect(slots[0].credits).toBe(750);
    expect(slots[0].tick).toBe(2880);
    expect(Persistence.getActiveSlotId()).toBe(slots[0].id);

    // Payload is loadable and normalised to v2 on disk.
    expect(Persistence.load(slots[0].id)).toBe(true);
    expect(usePlayerStore.getState().rating).toBe(5);
    const blob = JSON.parse(storage.getItem(`phantomnode_slot_v2_${slots[0].id}`)!);
    expect(blob.v).toBe(2);
  });

  it('migration is a no-op on re-run (does not duplicate)', () => {
    const storage = useMemory();
    writeLegacy(storage);

    Persistence.listSlots();
    const first = Persistence.listSlots();
    // Re-writing the legacy key must not re-trigger migration now a manifest exists.
    writeLegacy(storage);
    expect(Persistence.hasAnySave()).toBe(true);
    const second = Persistence.listSlots();
    expect(second).toHaveLength(1);
    expect(second[0].id).toBe(first[0].id);
    expect(storage.getItem(MANIFEST_KEY)).not.toBeNull();
  });

  it('does nothing when no legacy save exists', () => {
    const storage = useMemory();
    expect(Persistence.listSlots()).toHaveLength(0);
    // A manifest is only written lazily; no legacy → still no manifest.
    expect(storage.getItem(MANIFEST_KEY)).toBeNull();
  });
});

// ── export / import ──────────────────────────────────────────────────────────

describe('export → import round-trip', () => {
  it('imports under a fresh id with no collision and preserves payload', () => {
    seedStores({ credits: 5555, rating: 8, faction: 'vance', tick: 1440 });
    const srcId = Persistence.createSlot('Original');
    const exported = Persistence.exportSlot(srcId);
    expect(exported).not.toBe('');

    const newId = Persistence.importSlot(exported, 'Copy');
    expect(newId).not.toBe('');
    expect(newId).not.toBe(srcId);

    const slots = Persistence.listSlots();
    expect(slots).toHaveLength(2);
    const copy = slots.find((s) => s.id === newId)!;
    expect(copy.name).toBe('Copy');
    expect(copy.credits).toBe(5555);
    expect(copy.rating).toBe(8);
    expect(copy.faction).toBe('vance');

    // Loading the imported copy restores identical game state.
    useGameStore.setState({ credits: 0 });
    Persistence.load(newId);
    expect(useGameStore.getState().credits).toBe(5555);
  });

  it('exportSlot on unknown id returns empty; importSlot on garbage returns empty', () => {
    expect(Persistence.exportSlot('nope')).toBe('');
    expect(Persistence.importSlot('{not json')).toBe('');
    expect(Persistence.listSlots()).toHaveLength(0);
  });
});

// ── achievements round-trip (regression: re-fired toasts on load) ────────────

describe('achievements persistence', () => {
  it('saves the UI-store achievements onto the blob and restores them on load', () => {
    useUIStore.setState({ achievements: ['first_blood', 'veteran'] });
    const id = Persistence.createSlot('Earned');

    // A later session (or a fresh identity) drops the unlocked set…
    useUIStore.setState({ achievements: [] });
    expect(Persistence.load(id)).toBe(true);

    // …and loading the slot brings them back, so checkAchievements() sees them
    // as already unlocked and won't re-toast.
    expect(useUIStore.getState().achievements).toEqual([
      'first_blood',
      'veteran',
    ]);
  });

  it('clears any lingering toasts when a slot is loaded', () => {
    Persistence.createSlot('Blank');
    useUIStore.setState({
      toasts: [{ id: 't1', kind: 'info', title: 'stale', ttl: 5000 }],
    });
    Persistence.load();
    expect(useUIStore.getState().toasts).toHaveLength(0);
  });
});

// ── back-compat surface ──────────────────────────────────────────────────────

describe('back-compat methods', () => {
  it('hasSave mirrors hasAnySave', () => {
    expect(Persistence.hasSave()).toBe(false);
    Persistence.createSlot('X');
    expect(Persistence.hasSave()).toBe(true);
  });

  it('clear() removes the active slot', () => {
    Persistence.createSlot('X');
    Persistence.clear();
    expect(Persistence.hasSave()).toBe(false);
  });
});

// ── debug hooks ──────────────────────────────────────────────────────────────

describe('the previous owner\'s debug hooks', () => {
  it('round-trips used hooks, board state and the mark', () => {
    useCheatStore.setState({
      usedCodeIds: ['xyzzy', 'motherlode'],
      boardInstalled: true,
      mark: 'compromised',
    });
    const id = Persistence.createSlot('Sandbox');

    useCheatStore.getState().reset();
    expect(Persistence.load(id)).toBe(true);

    expect(useCheatStore.getState().usedCodeIds).toEqual(['xyzzy', 'motherlode']);
    expect(useCheatStore.getState().boardInstalled).toBe(true);
    expect(useCheatStore.getState().mark).toBe('compromised');
  });

  it('restores a pre-hook save as an unmarked run with nothing used', () => {
    // An old save is not retroactively accused of something it never did.
    useCheatStore.getState().reset();
    const id = Persistence.createSlot('Old');
    const raw = JSON.parse(Persistence.exportSlot(id));
    delete raw.cheats;

    // Dirty the live store, then load the hook-less blob over it.
    useCheatStore.setState({
      usedCodeIds: ['motherlode'],
      boardInstalled: true,
      mark: 'compromised',
    });
    const imported = Persistence.importSlot(JSON.stringify(raw), 'Old (no hooks)');
    expect(Persistence.load(imported)).toBe(true);

    expect(useCheatStore.getState().usedCodeIds).toEqual([]);
    expect(useCheatStore.getState().boardInstalled).toBe(false);
    expect(useCheatStore.getState().mark).toBe('clean');
  });

  it('does not inherit the outgoing run\'s mark across a load', () => {
    useCheatStore.getState().reset();
    const clean = Persistence.createSlot('Honest');

    useCheatStore.setState({ mark: 'compromised', usedCodeIds: ['motherlode'] });
    expect(Persistence.load(clean)).toBe(true);
    expect(useCheatStore.getState().mark).toBe('clean');
  });
});

describe('the mark on the load list', () => {
  it('rides on slot metadata, so the list can badge without parsing a blob', () => {
    useCheatStore.setState({ mark: 'compromised', usedCodeIds: ['motherlode'] });
    const id = Persistence.createSlot('Sandbox');

    const meta = Persistence.listSlots().find((s) => s.id === id)!;
    expect(meta.mark).toBe('compromised');
  });

  it('reads clean for a run that never touched a hook', () => {
    useCheatStore.getState().reset();
    const id = Persistence.createSlot('Honest');
    expect(Persistence.listSlots().find((s) => s.id === id)!.mark).toBe('clean');
  });

  it('a pre-hook slot lists as clean rather than undefined-looking', () => {
    useCheatStore.getState().reset();
    const id = Persistence.createSlot('Old');
    const raw = JSON.parse(Persistence.exportSlot(id));
    delete raw.cheats;
    const imported = Persistence.importSlot(JSON.stringify(raw), 'Old');
    expect(Persistence.listSlots().find((s) => s.id === imported)!.mark).toBe('clean');
  });

  it('the mark is permanent for a save — playing on cannot launder it', () => {
    useCheatStore.getState().reset();
    useCheatStore.setState({ mark: 'compromised' });
    const id = Persistence.createSlot('Run');

    // Play on honestly, save again over the same slot.
    Persistence.save(id);

    expect(Persistence.listSlots().find((s) => s.id === id)!.mark).toBe('compromised');
    expect(Persistence.load(id)).toBe(true);
    expect(useCheatStore.getState().mark).toBe('compromised');
  });
});

// ── world seed ───────────────────────────────────────────────────────────────

describe('the world seed', () => {
  it('round-trips, so a save keeps the world it was played in', () => {
    useNetworkStore.getState().setWorldSeed(987654);
    const id = Persistence.createSlot('Seeded');

    useNetworkStore.getState().setWorldSeed(1);
    expect(Persistence.load(id)).toBe(true);

    expect(useNetworkStore.getState().worldSeed).toBe(987654);
    expect(getWorldSeed()).toBe(987654);
  });

  it('restores through the store action, so the engine snapshot follows', () => {
    // Setting the field alone would leave the outgoing run's shelves cached
    // under the incoming save.
    useNetworkStore.getState().setWorldSeed(555);
    const id = Persistence.createSlot('A');
    useNetworkStore.getState().setWorldSeed(666);
    Persistence.load(id);
    expect(getWorldSeed()).toBe(useNetworkStore.getState().worldSeed);
  });

  it('a pre-seed save loads the fixed world it was played in', () => {
    useNetworkStore.getState().setWorldSeed(0);
    const id = Persistence.createSlot('Old');
    const raw = JSON.parse(Persistence.exportSlot(id));
    delete raw.network.worldSeed;

    useNetworkStore.getState().setWorldSeed(4242);
    const imported = Persistence.importSlot(JSON.stringify(raw), 'Old (no seed)');
    Persistence.load(imported);

    expect(useNetworkStore.getState().worldSeed).toBe(0);
  });
});

// ── record mutation overlay ──────────────────────────────────────────────────

describe('the record mutation overlay', () => {
  it('round-trips, so a record edit survives save/load', () => {
    useNetworkStore.getState().setWorldSeed(321);
    const person = getPopulation().identities[2]!;
    useNetworkStore.getState().editRecord(person.id, 'civil.deceased', 1);
    const id = Persistence.createSlot('Edited');

    // Wander off to a different world with no edits.
    useNetworkStore.getState().setWorldSeed(322);
    useNetworkStore.getState().hydrateRecordMutations({});
    expect(getPopulation().byId.has(person.id)).toBe(false);

    expect(Persistence.load(id)).toBe(true);
    expect(useNetworkStore.getState().recordMutations[person.id]!['civil.deceased']).toBe(1);
    expect(getPopulation().civil(person.id)!.deceased).toBe(true);
    expect(getPopulation().civil(person.id)!.status).toBe('deceased');
  });

  it('a pre-overlay save loads with an empty overlay', () => {
    useNetworkStore.getState().setWorldSeed(0);
    useNetworkStore.getState().hydrateRecordMutations({});
    const id = Persistence.createSlot('OldNoOverlay');
    const raw = JSON.parse(Persistence.exportSlot(id));
    delete raw.network.recordMutations;

    const imported = Persistence.importSlot(JSON.stringify(raw), 'no overlay');
    Persistence.load(imported);

    expect(useNetworkStore.getState().recordMutations).toEqual({});
  });
});

// ── ethics axis ──────────────────────────────────────────────────────────────

describe('the ethics axis', () => {
  it('round-trips, so who you have been survives a reload', () => {
    usePlayerStore.getState().shiftEthics(-37);
    const saved = usePlayerStore.getState().ethics;
    const id = Persistence.createSlot('Ethical');

    usePlayerStore.getState().shiftEthics(1000); // wander off
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().ethics).toBe(saved);
  });

  it('a pre-ethics save loads centred', () => {
    usePlayerStore.getState().shiftEthics(0);
    const id = Persistence.createSlot('OldNoEthics');
    const raw = JSON.parse(Persistence.exportSlot(id));
    delete raw.player.ethics;
    const imported = Persistence.importSlot(JSON.stringify(raw), 'no ethics');
    Persistence.load(imported);
    expect(usePlayerStore.getState().ethics).toBe(0);
  });

  it('the announced rung round-trips, so a reload re-fires nothing (#327)', () => {
    usePlayerStore.getState().shiftEthics(-100);
    // Consume the crossing, exactly as the tick drain does — the scene has now
    // said its piece about where this identity stands.
    usePlayerStore.getState().consumeStandingCrossing();
    const announced = usePlayerStore.getState().announcedRung;
    const id = Persistence.createSlot('Announced');

    usePlayerStore.getState().resetAll(); // wander off
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().announcedRung).toBe(announced);
    // The guarantee this whole field exists for.
    expect(usePlayerStore.getState().consumeStandingCrossing()).toBeNull();
  });

  it('a pre-telegraph save is caught up rather than caught out', () => {
    usePlayerStore.getState().shiftEthics(-100);
    const id = Persistence.createSlot('OldNoTelegraph');
    const raw = JSON.parse(Persistence.exportSlot(id));
    delete raw.player.announcedRung;
    delete raw.player.standingRemarks;
    const imported = Persistence.importSlot(JSON.stringify(raw), 'no telegraph');
    Persistence.load(imported);
    // An existing identity is never told about a crossing it already lived
    // through — the announced rung is derived from where it already stands.
    expect(usePlayerStore.getState().consumeStandingCrossing()).toBeNull();
  });

  it('the rap sheet round-trips (your record survives a reload)', () => {
    usePlayerStore.getState().resetAll();
    usePlayerStore.getState().addConviction('Unauthorised systems access', 5);
    const id = Persistence.createSlot('Convicted');
    usePlayerStore.getState().scrubConvictions();
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().convictions).toHaveLength(1);
  });
});

// ── plot arc ─────────────────────────────────────────────────────────────────

describe('the Phantom Node arc', () => {
  it('round-trips its progress, so the story resumes where it left off', () => {
    usePlotStore.getState().startArc(0);
    usePlotStore.getState().tickPlot(usePlotStore.getState().pending[0]!.runAtTick);
    const firedBefore = [...usePlotStore.getState().fired];
    expect(firedBefore).toContain('1.1');
    const id = Persistence.createSlot('Arc');

    usePlotStore.getState().reset(); // wander off — arc unstarted
    expect(usePlotStore.getState().started).toBe(false);

    expect(Persistence.load(id)).toBe(true);
    expect(usePlotStore.getState().started).toBe(true);
    expect(usePlotStore.getState().fired).toEqual(firedBefore);
  });

  it('a pre-plot save loads with the arc unstarted', () => {
    usePlotStore.getState().reset();
    const id = Persistence.createSlot('OldNoPlot');
    const raw = JSON.parse(Persistence.exportSlot(id));
    delete raw.plot;
    const imported = Persistence.importSlot(JSON.stringify(raw), 'no plot');
    Persistence.load(imported);
    expect(usePlotStore.getState().started).toBe(false);
  });
});

describe('Persistence — the graveyard outlives the run', () => {
  const stone = (handle: string) =>
    ObituaryEngine.evaluate({
      handle,
      diedAt: 1,
      tick: 60 * 24 * 3,
      cause: 'Gateway seized',
      credits: 100,
      rating: 10,
      ethics: 0,
      totalHacks: 5,
      totalTraceEscapes: 1,
      peopleBurned: 2,
      systemsDestroyed: 0,
      highSecBreaches: 1,
    });

  beforeEach(() => {
    useMemory();
  });

  it('is empty on a fresh install, and does not throw', () => {
    expect(Persistence.listGraveyard()).toEqual([]);
  });

  it('round-trips a headstone', () => {
    Persistence.addObituary(stone('AGENT_A'));
    const out = Persistence.listGraveyard();
    expect(out).toHaveLength(1);
    expect(out[0]!.handle).toBe('AGENT_A');
    expect(out[0]!.peopleBurned).toBe(2);
  });

  it('keeps the newest first', () => {
    Persistence.addObituary(stone('OLD'));
    Persistence.addObituary(stone('NEW'));
    expect(Persistence.listGraveyard().map((o) => o.handle)).toEqual(['NEW', 'OLD']);
  });

  it('SURVIVES hardReset — the guarantee this whole feature stands on', () => {
    Persistence.addObituary(stone('THE_DEAD'));
    useGameStore.getState().hardReset();
    expect(Persistence.listGraveyard().map((o) => o.handle)).toEqual(['THE_DEAD']);
  });

  it('survives creating and loading a whole new slot', () => {
    Persistence.addObituary(stone('THE_DEAD'));
    useGameStore.getState().hardReset();
    const id = Persistence.createSlot('next life');
    Persistence.load(id);
    expect(Persistence.listGraveyard()).toHaveLength(1);
  });

  it('lives outside every slot payload', () => {
    const storage = useMemory();
    Persistence.addObituary(stone('THE_DEAD'));
    const id = Persistence.createSlot('run');
    const blob = storage.getItem(`phantomnode_slot_v2_${id}`)!;
    expect(blob).not.toContain('THE_DEAD');
  });

  it('is only ever cleared explicitly', () => {
    Persistence.addObituary(stone('A'));
    Persistence.clearGraveyard();
    expect(Persistence.listGraveyard()).toEqual([]);
  });

  it('reads corrupt storage as empty rather than throwing', () => {
    const storage = useMemory();
    storage.setItem('phantomnode_graveyard_v1', '{not json');
    expect(Persistence.listGraveyard()).toEqual([]);
  });
});

describe('Persistence — obituary counters ride the slot', () => {
  beforeEach(() => {
    useMemory();
    usePlayerStore.getState().resetAll();
  });

  it('round-trips the three counters', () => {
    usePlayerStore.setState({
      peopleBurned: 4,
      systemsDestroyed: 2,
      highSecBreaches: 7,
    });
    const id = Persistence.createSlot('run');
    usePlayerStore.getState().resetAll();
    Persistence.load(id);
    const p = usePlayerStore.getState();
    expect(p.peopleBurned).toBe(4);
    expect(p.systemsDestroyed).toBe(2);
    expect(p.highSecBreaches).toBe(7);
  });

  it('a new identity does not inherit the dead run’s counters', () => {
    usePlayerStore.setState({ peopleBurned: 9, systemsDestroyed: 9, highSecBreaches: 9 });
    useGameStore.getState().hardReset();
    const p = usePlayerStore.getState();
    expect(p.peopleBurned).toBe(0);
    expect(p.systemsDestroyed).toBe(0);
    expect(p.highSecBreaches).toBe(0);
  });

  it('a pre-graveyard save loads with zeroed counters rather than throwing', () => {
    const storage = useMemory();
    usePlayerStore.setState({ peopleBurned: 5 });
    const id = Persistence.createSlot('legacy');
    const key = `phantomnode_slot_v2_${id}`;
    const blob = JSON.parse(storage.getItem(key)!);
    delete blob.player.peopleBurned;
    delete blob.player.systemsDestroyed;
    delete blob.player.highSecBreaches;
    storage.setItem(key, JSON.stringify(blob));
    usePlayerStore.getState().resetAll();
    expect(Persistence.load(id)).toBe(true);
    expect(usePlayerStore.getState().peopleBurned).toBe(0);
  });
});

describe('Persistence — the upkeep clock rides the slot', () => {
  beforeEach(() => {
    useMemory();
    useGameStore.getState().hardReset();
  });

  it('round-trips the due date, the arrears and the one-shot warning flag', () => {
    useFinanceStore.setState({ dueTick: 7400, arrears: 930, warned: true });
    const id = Persistence.createSlot('run');
    useFinanceStore.getState().reset();
    Persistence.load(id);
    expect(useFinanceStore.getState()).toMatchObject({
      dueTick: 7400,
      arrears: 930,
      warned: true,
    });
  });

  it('a new identity does not inherit the dead run’s debt', () => {
    useFinanceStore.setState({ dueTick: 9000, arrears: 5000, warned: true });
    useGameStore.getState().hardReset();
    expect(useFinanceStore.getState()).toMatchObject({ dueTick: 0, arrears: 0, warned: false });
  });

  /**
   * The rule that keeps an old save from being punished for its age: a pre-
   * finance blob has no `finance` block, and must restore UNSCHEDULED so the
   * next tick schedules the first bill forward. Restoring it as "due at tick 0"
   * would hand a returning player an instant overdue notice for a meter that
   * did not exist when they saved.
   */
  it('a pre-finance save loads unscheduled rather than instantly overdue', () => {
    const storage = useMemory();
    useFinanceStore.setState({ dueTick: 4000, arrears: 250, warned: true });
    const id = Persistence.createSlot('legacy');
    const key = `phantomnode_slot_v2_${id}`;
    const blob = JSON.parse(storage.getItem(key)!);
    delete blob.finance;
    storage.setItem(key, JSON.stringify(blob));

    useFinanceStore.getState().reset();
    expect(Persistence.load(id)).toBe(true);
    expect(useFinanceStore.getState()).toMatchObject({ dueTick: 0, arrears: 0, warned: false });

    // ...and the first tick after the load schedules it forward, not backward.
    useFinanceStore.getState().tickFinance(12_000);
    expect(useFinanceStore.getState().dueTick).toBeGreaterThan(12_000);
  });
});

describe('Persistence — the default counter rides the slot', () => {
  beforeEach(() => {
    useMemory();
    useGameStore.getState().hardReset();
  });

  it('round-trips the missed-cycle counter', () => {
    useFinanceStore.setState({ dueTick: 8000, arrears: 400, warned: false, missedCycles: 2 });
    const id = Persistence.createSlot('run');
    useFinanceStore.getState().reset();
    Persistence.load(id);
    expect(useFinanceStore.getState().missedCycles).toBe(2);
  });

  /**
   * A slice-1 save has arrears but no counter. Restoring it as 0 hands the
   * player their grace back rather than seizing a part on the next bill for a
   * default they were never told they were in.
   */
  it('a save from before default existed restores with full grace', () => {
    const storage = useMemory();
    useFinanceStore.setState({ dueTick: 8000, arrears: 900, warned: true, missedCycles: 3 });
    const id = Persistence.createSlot('legacy');
    const key = `phantomnode_slot_v2_${id}`;
    const blob = JSON.parse(storage.getItem(key)!);
    delete blob.finance.missedCycles;
    storage.setItem(key, JSON.stringify(blob));

    useFinanceStore.getState().reset();
    expect(Persistence.load(id)).toBe(true);
    expect(useFinanceStore.getState().arrears).toBe(900);
    expect(useFinanceStore.getState().missedCycles).toBe(0);
  });
});

describe('Persistence — the loan rides the slot', () => {
  beforeEach(() => {
    useMemory();
    useGameStore.getState().hardReset();
  });

  it('round-trips the principal and the credit rating', () => {
    useFinanceStore.setState({ dueTick: 8000, principal: 12_500, creditRating: 41 });
    const id = Persistence.createSlot('run');
    useFinanceStore.getState().reset();
    Persistence.load(id);
    expect(useFinanceStore.getState().principal).toBe(12_500);
    expect(useFinanceStore.getState().creditRating).toBe(41);
  });

  /**
   * A save from before borrowing existed has neither field. It must load with
   * no loan — and with the ratchet re-seeding from live reputation on the next
   * tick, so nobody loses standing they had already earned.
   */
  it('a save from before borrowing loads debt-free and re-seeds the ratchet', () => {
    const storage = useMemory();
    useFinanceStore.setState({ dueTick: 8000, principal: 9_000, creditRating: 55 });
    const id = Persistence.createSlot('legacy');
    const key = `phantomnode_slot_v2_${id}`;
    const blob = JSON.parse(storage.getItem(key)!);
    delete blob.finance.principal;
    delete blob.finance.creditRating;
    storage.setItem(key, JSON.stringify(blob));

    useFinanceStore.getState().reset();
    expect(Persistence.load(id)).toBe(true);
    expect(useFinanceStore.getState().principal).toBe(0);
    expect(useFinanceStore.getState().creditRating).toBe(0);

    usePlayerStore.setState({ rating: 33 });
    useFinanceStore.getState().tickFinance(10);
    expect(useFinanceStore.getState().creditRating).toBe(33);
  });
});
