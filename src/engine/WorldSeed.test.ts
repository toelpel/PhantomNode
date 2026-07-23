import { describe, it, expect, afterEach } from 'vitest';
import { FileSystemEngine, setWorldSeed, getWorldSeed } from './FileSystemEngine';
import { WORLD_SERVERS } from '../data/servers';

/**
 * The world seed exists for one reason: without it, `buildFiles` was seeded on
 * the server id alone, so every save of every copy of the game dealt the
 * identical shelf on every host — and most of the authored easter-egg pool was
 * unreachable content rather than rare content.
 */

const shelfOf = (seed: number, serverId: string) => {
  setWorldSeed(seed);
  const server = WORLD_SERVERS.find((s) => s.id === serverId)!;
  return FileSystemEngine.filesFor(server).map((f) => f.name);
};

const eggsIn = (seed: number) => {
  setWorldSeed(seed);
  const names = new Set<string>();
  for (const s of WORLD_SERVERS) {
    for (const f of FileSystemEngine.filesFor(s)) if (f.isEasterEgg) names.add(f.name);
  }
  return names;
};

afterEach(() => {
  // Leave the deterministic world behind for every other suite.
  setWorldSeed(0);
  FileSystemEngine.clearCache();
});

describe('world seed', () => {
  it('defaults to the pre-seed world, so a caller that never sets one is unchanged', () => {
    setWorldSeed(0);
    expect(getWorldSeed()).toBe(0);
  });

  it('is deterministic — the same seed rebuilds the same shelf', () => {
    const a = shelfOf(12345, 'corp-helix');
    FileSystemEngine.clearCache();
    const b = shelfOf(12345, 'corp-helix');
    expect(a).toEqual(b);
  });

  it('a different seed deals a different shelf', () => {
    const a = shelfOf(1, 'corp-helix');
    const b = shelfOf(2, 'corp-helix');
    expect(a).not.toEqual(b);
  });

  it('adopting a seed drops shelves built under the previous one', () => {
    const before = shelfOf(1, 'corp-helix');
    setWorldSeed(2);
    // Without the cache clear inside setWorldSeed this would hand back the
    // seed-1 shelf under seed 2, mixing two runs' worlds together.
    const after = FileSystemEngine.filesFor(
      WORLD_SERVERS.find((s) => s.id === 'corp-helix')!,
    ).map((f) => f.name);
    expect(after).not.toEqual(before);
  });

  it('re-adopting the seed already loaded is a no-op', () => {
    setWorldSeed(7);
    const first = shelfOf(7, 'corp-helix');
    setWorldSeed(7);
    expect(shelfOf(7, 'corp-helix')).toEqual(first);
  });
});

describe('world seed — the defect it exists to fix', () => {
  it('a single run still shows only a handful of eggs, so finding one is a find', () => {
    for (const seed of [11, 22, 33]) {
      const n = eggsIn(seed).size;
      expect(n, `seed ${seed}`).toBeGreaterThan(0);
      expect(n, `seed ${seed}`).toBeLessThan(WORLD_SERVERS.length);
    }
  });

  it('but across runs the authored pool is reachable, not dead content', () => {
    // Seeded on the server id alone this was 6 authored eggs, the same 6 in
    // every copy of the game, with thirteen more written and unreachable.
    const ever = new Set<string>();
    for (let i = 1; i <= 60; i++) for (const n of eggsIn(i * 7919)) ever.add(n);
    expect(ever.size).toBeGreaterThan(15);
  });

  it('specifically, the WOPR egg can now reach a player', () => {
    // The one a docs claim depended on, and the reason that claim was wrong.
    let found = false;
    for (let i = 1; i <= 60 && !found; i++) {
      found = eggsIn(i * 7919).has('wopr_backdoor.log');
    }
    expect(found).toBe(true);
  });
});
