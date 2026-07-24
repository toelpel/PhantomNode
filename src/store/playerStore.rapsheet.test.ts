import { beforeEach, afterEach, describe, it, expect } from 'vitest';
import { usePlayerStore } from './playerStore';
import { useLegalStore } from './legalStore';
import { FileSystemEngine, setWorldSeed, setPlayerRapSheet } from '../engine/FileSystemEngine';
import { setIdentityWorld } from '../engine/IdentityEngine';
import { WORLD_SERVERS } from '../data/servers';

/**
 * The rap sheet: getting traced home writes a conviction onto your own record,
 * which surfaces on the Criminal Database as a findable, scrub-able file — the
 * diegetic face of heat.
 */

const criminalDb = () => WORLD_SERVERS.find((s) => s.recordDb === 'criminal')!;
const ownRecord = () =>
  FileSystemEngine.filesFor(criminalDb()).find((f) => f.identityId === 'you');

beforeEach(() => {
  usePlayerStore.getState().resetAll();
  setIdentityWorld(0, {});
  setWorldSeed(0);
  FileSystemEngine.clearCache();
});
afterEach(() => {
  setPlayerRapSheet([]);
  FileSystemEngine.clearCache();
});

describe('playerStore — rap sheet', () => {
  it('a clean record shows no player file on the Criminal DB', () => {
    expect(ownRecord()).toBeUndefined();
  });

  it('a conviction surfaces your record on the Criminal DB (no subject → M1-safe)', () => {
    usePlayerStore.getState().addConviction('Unauthorised systems access', 100);
    const rec = ownRecord();
    expect(rec).toBeDefined();
    expect(rec!.subject).toBeUndefined();
    expect(rec!.contents).toContain('Unauthorised systems access');
  });

  it('scrubbing wipes it back off the board', () => {
    usePlayerStore.getState().addConviction('x', 1);
    expect(ownRecord()).toBeDefined();
    usePlayerStore.getState().scrubConvictions();
    expect(ownRecord()).toBeUndefined();
  });

  it('getting traced home (legal openCase) writes a conviction', () => {
    expect(usePlayerStore.getState().convictions).toHaveLength(0);
    useLegalStore.getState().openCase(0.6, 50);
    expect(usePlayerStore.getState().convictions.length).toBeGreaterThan(0);
    expect(ownRecord()).toBeDefined();
  });

  it('a new identity starts with a clean record', () => {
    usePlayerStore.getState().addConviction('x', 1);
    usePlayerStore.getState().resetAll();
    expect(usePlayerStore.getState().convictions).toHaveLength(0);
    expect(ownRecord()).toBeUndefined();
  });
});
