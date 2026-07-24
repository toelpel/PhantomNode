import { beforeEach, afterEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';
import { ownerIdentityFor, getPopulation } from '../engine/IdentityEngine';

const livingId = () =>
  getPopulation().identities.find((p) => !getPopulation().civil(p.id)!.deceased)!.id;

/**
 * Slice 2 wiring: a seed change on the store must rebuild the identity
 * population, and every host's owner must resolve to a real person inside it —
 * one unified notion of a person, drawn from the graph.
 */
describe('networkStore — identity world wiring', () => {
  beforeEach(() => {
    useNetworkStore.getState().setWorldSeed(0);
    useNetworkStore.getState().hydrateRecordMutations({});
  });
  afterEach(() => {
    useNetworkStore.getState().hydrateRecordMutations({});
    useNetworkStore.getState().setWorldSeed(0);
  });

  it('setWorldSeed rebuilds the population and host owners resolve into it', () => {
    const store = useNetworkStore.getState();
    store.setWorldSeed(4242);
    const server = store.servers[1]!;
    const owner = ownerIdentityFor(server.id);
    expect(owner).toBeDefined();
    expect(getPopulation().byId.has(owner!.id)).toBe(true);
  });

  it('a different seed regenerates the world (owner mapping moves)', () => {
    const store = useNetworkStore.getState();
    const id = store.servers[2]!.id;
    store.setWorldSeed(1000);
    const a = ownerIdentityFor(id)!.name;
    store.setWorldSeed(2000);
    const b = ownerIdentityFor(id)!.name;
    store.setWorldSeed(1000);
    expect(ownerIdentityFor(id)!.name).toBe(a);
    expect(b).not.toBe(a);
  });

  it('financial records attach to the live bank servers', () => {
    const store = useNetworkStore.getState();
    store.setWorldSeed(31337);
    const bankIds = store.servers.filter((s) => s.type === 'bank').map((s) => s.id);
    expect(bankIds.length).toBeGreaterThan(0);
    const pop = getPopulation();
    for (const person of pop.identities.slice(0, 20)) {
      expect(bankIds).toContain(pop.financial(person.id)!.bankServerId);
    }
  });

  it('editRecord lays an edit that persists in the store and reads back', () => {
    const store = useNetworkStore.getState();
    store.setWorldSeed(909);
    const id = livingId();
    store.editRecord(id, 'civil.deceased', 1);
    expect(useNetworkStore.getState().recordMutations[id]!['civil.deceased']).toBe(1);
    expect(getPopulation().civil(id)!.deceased).toBe(true);
  });

  it('hydrateRecordMutations replays a whole overlay (save-restore path)', () => {
    const store = useNetworkStore.getState();
    store.setWorldSeed(909);
    const person = getPopulation().identities[3]!;
    store.hydrateRecordMutations({ [person.id]: { 'financial.balance': 999 } });
    expect(getPopulation().financial(person.id)!.balance).toBe(999);
  });

  it('resetSession clears the overlay (a new identity starts clean)', () => {
    const store = useNetworkStore.getState();
    store.setWorldSeed(909);
    store.editRecord(livingId(), 'civil.deceased', 1);
    store.resetSession();
    expect(useNetworkStore.getState().recordMutations).toEqual({});
  });
});
