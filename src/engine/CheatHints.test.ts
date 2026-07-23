import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { FileSystemEngine } from './FileSystemEngine';
import {
  CheatEngine,
  getUndiscoveredHooks,
  setUndiscoveredHooks,
} from './CheatEngine';
import { CHEATS } from '../data/cheats';
import { WORLD_SERVERS } from '../data/servers';
import type { WorldServer } from '../types/network';

/**
 * The hint layer. Hints ride the existing easter-egg channel, which is what
 * gives them their exclusion from contract objectives for free — and that
 * exclusion is load-bearing, so it is asserted directly rather than assumed.
 */

/** Every file on every host in the world, so the assertions cover the pool. */
function allFiles(): { server: WorldServer; files: ReturnType<typeof FileSystemEngine.filesFor> }[] {
  return WORLD_SERVERS.map((server) => ({
    server,
    files: FileSystemEngine.filesFor(server),
  }));
}

const HINT_NAMES = new Set([
  '_scratch_4am.txt',
  're_old_machines.eml',
  'forum_thread_saved.txt',
  'handover_notes.md',
]);

const hintFiles = () =>
  allFiles().flatMap(({ server, files }) =>
    files.filter((f) => HINT_NAMES.has(f.name)).map((f) => ({ server, file: f })),
  );

describe('hint files in the world', () => {
  beforeEach(() => {
    // Nothing found yet — the default state of a fresh run. The shelf cache
    // has to go with it, since it is what makes a host's files stable.
    setUndiscoveredHooks(CHEATS.map((c) => c.id));
    FileSystemEngine.clearCache();
  });

  it('are rare — a minority of hosts carry one', () => {
    const hosts = new Set(hintFiles().map((h) => h.server.id));
    expect(hosts.size).toBeLessThan(WORLD_SERVERS.length / 2);
  });

  it('are excluded from contract objectives on every host', () => {
    // THE load-bearing one. `targetFileFor` filters on `!isEasterEgg && subject`,
    // so a hint can never be the wanted file — which means grabbing one can
    // never be mistaken for the wrong payload. Same structural exclusion the
    // music releases rely on.
    for (const server of WORLD_SERVERS) {
      const target = FileSystemEngine.targetFileFor(server, 'seed-a');
      if (!target) continue;
      expect(HINT_NAMES.has(target.name), `${server.id} → ${target.name}`).toBe(false);
    }
  });

  it('carry no subject of record at all, which is why the exclusion holds', () => {
    for (const { file } of hintFiles()) {
      expect(file.subject).toBeUndefined();
      expect(file.isEasterEgg).toBe(true);
    }
  });

  it('carry the same joke value as every other egg', () => {
    // Every file on a host is worth something — an existing invariant of this
    // world, pinned by FileSystemEngine's own suite. The notes fit into it
    // rather than punching a hole in it. Reading is free regardless: `cat`
    // always is, and that is what "curiosity is not taxed" actually means.
    for (const { file } of hintFiles()) {
      expect(file.saleValue).toBe(1337);
    }
  });

  it('never contain a code', () => {
    const codes = CHEATS.map((c) => CheatEngine.normalise(c.code));
    for (const { file } of hintFiles()) {
      const body = CheatEngine.normalise(file.contents);
      for (const code of codes) {
        expect(body.includes(code), `${file.name} leaks "${code}"`).toBe(false);
      }
    }
  });

  it('are deterministic per host — the same seed gives the same shelf', () => {
    for (const server of WORLD_SERVERS.slice(0, 6)) {
      const a = FileSystemEngine.filesFor(server).map((f) => f.name);
      const b = FileSystemEngine.filesFor(server).map((f) => f.name);
      expect(a).toEqual(b);
    }
  });
});

describe('hints point at doors that are still shut', () => {
  const originalIds = CHEATS.map((c) => c.id);

  afterEach(() => {
    setUndiscoveredHooks(originalIds);
    FileSystemEngine.clearCache();
  });

  it('draw only from the undiscovered set', () => {
    const target = CHEATS.find((c) => c.hints.length > 0)!;
    setUndiscoveredHooks([target.id]);
    FileSystemEngine.clearCache();

    const bodies = hintFiles().map((h) => h.file.contents);
    // Whatever hint text appears, it has to be one of the target's own.
    for (const body of bodies) {
      const matched = target.hints.some((h) => body.includes(h));
      expect(matched, body.slice(0, 90)).toBe(true);
    }
  });

  it('fall back to the whole catalogue once everything is found', () => {
    // A world with no hints left in it reads as a broken world. A nudge toward
    // something already collected is only a wink.
    setUndiscoveredHooks([]);
    FileSystemEngine.clearCache();
    const all = CHEATS.flatMap((c) => c.hints);
    for (const { file } of hintFiles()) {
      expect(all.some((h) => file.contents.includes(h))).toBe(true);
    }
  });

  it('an empty snapshot resolves to the whole catalogue, not to nothing', () => {
    setUndiscoveredHooks([]);
    expect(getUndiscoveredHooks(originalIds)).toEqual(originalIds);
  });

  it('a published snapshot is what the readers get', () => {
    setUndiscoveredHooks(['xyzzy']);
    expect(getUndiscoveredHooks(originalIds)).toEqual(['xyzzy']);
  });
});

describe('every hook the world can hint at is reachable', () => {
  it('joshua resolves, so the WOPR egg would lead somewhere if a host held it', () => {
    // NB: `wopr_backdoor.log` is in the easter-egg POOL but the seeded
    // placement puts it on no host in the shipped world — only 8 of the 19
    // eggs are ever dealt. So it is not a live hint today, and the hint layer
    // does not depend on it: `joshua` carries its own hint text through the
    // notes-and-IRC channel like every other hook. Asserting placement here
    // would be asserting a lottery result.
    expect(CheatEngine.resolve('joshua')).not.toBeNull();
  });

  it('every hook carries at least one hint, so none is unguessable', () => {
    for (const c of CHEATS) {
      expect(c.hints.length, `${c.id} has no hint at all`).toBeGreaterThan(0);
    }
  });

  it('the world actually deals hint files — the layer is not theoretical', () => {
    // The egg pool's own distribution is the cautionary tale here: 11 of its 19
    // entries never reach a host. Hint notes roll independently of that
    // lottery, and this pins that they genuinely land.
    expect(hintFiles().length).toBeGreaterThan(0);
  });
});
