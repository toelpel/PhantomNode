import { describe, it, expect } from 'vitest';
import { PING_ADDRESSES } from './pingAddresses';
import { SHELL_EGGS } from './shellEggs';
import { CHEATS } from './cheats';
import { WORLD_SERVERS } from './servers';
import { PingEngine } from '../engine/PingEngine';
import { NetworkEngine } from '../engine/NetworkEngine';
import { ShellEngine } from '../engine/ShellEngine';

/**
 * Address-catalog invariants.
 *
 * Prior art: `EggEngine.test.ts` and `CheatHints.test.ts`, which grade the same
 * class of rule over the word catalogs. Every one of these is a thing a
 * well-meaning future edit breaks in a way nobody notices until a player types
 * an address and gets a timeout where an egg used to be.
 */

describe('the address catalog', () => {
  it('claims each address only once, counting aliases', () => {
    const seen = new Map<string, string>();
    for (const def of PING_ADDRESSES) {
      for (const spelling of [def.address, ...(def.aliases ?? [])]) {
        expect(seen.has(spelling), `${spelling} claimed twice`).toBe(false);
        seen.set(spelling, def.eggId);
      }
    }
  });

  it('is a collection rather than a proof of concept', () => {
    expect(PING_ADDRESSES.length).toBeGreaterThanOrEqual(10);
  });

  it('gives every entry but the loopback its own prose', () => {
    // An absent reply is a statement that the command owns that one, because
    // its answer depends on live state. Exactly one entry may say so.
    const dynamic = PING_ADDRESSES.filter((d) => !d.reply);
    expect(dynamic.map((d) => d.address)).toEqual(['127.0.0.1']);
    for (const def of PING_ADDRESSES) {
      if (!def.reply) continue;
      expect(def.reply.length, def.address).toBeGreaterThan(3);
    }
  });

  it('separates machine output from commentary by indentation', () => {
    // The shell tones these lines by that indentation rather than by sniffing
    // the prose, so the convention is load-bearing: a commentary line written
    // flush left renders as output, and a stray one-space indent renders as
    // neither.
    for (const def of PING_ADDRESSES) {
      for (const l of def.reply ?? []) {
        if (!l.trim()) continue;
        const indent = l.length - l.trimStart().length;
        expect([0, 2], `${def.address}: "${l}"`).toContain(indent);
      }
    }
  });

  it('writes a different answer for every address', () => {
    // The value of the channel is that a player who knows what an address
    // means can predict roughly what will happen. Two addresses sharing a
    // reply are one egg with two names.
    const bodies = PING_ADDRESSES.filter((d) => d.reply).map((d) => d.reply!.join('\n'));
    expect(new Set(bodies).size).toBe(bodies.length);
  });

  it('holds only canonical dotted quads as addresses', () => {
    // A non-canonical form would never be matched: the token is normalised
    // before lookup, so `08.08.08.08` in the table is an entry that can never
    // fire.
    for (const def of PING_ADDRESSES) {
      expect(PingEngine.parseIpv4(def.address), def.address).toBe(def.address);
    }
  });

  it('points every entry at an egg the shell catalog actually has', () => {
    const ids = new Set(SHELL_EGGS.map((e) => e.id));
    for (const def of PING_ADDRESSES) {
      expect(ids.has(def.eggId), def.eggId).toBe(true);
    }
  });

  it('gives each address its own egg', () => {
    const ids = PING_ADDRESSES.map((d) => d.eggId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('marks every address egg unlisted, because Tab cannot reach one', () => {
    const byId = new Map(SHELL_EGGS.map((e) => [e.id, e]));
    for (const def of PING_ADDRESSES) {
      expect(byId.get(def.eggId)!.discoverable, def.address).toBe(false);
    }
  });

  it('names the address in the egg trigger, so the collection card reads right', () => {
    const byId = new Map(SHELL_EGGS.map((e) => [e.id, e]));
    for (const def of PING_ADDRESSES) {
      expect(byId.get(def.eggId)!.trigger, def.address).toContain(def.address);
    }
  });

  it('never collides with a debug-hook code', () => {
    // Hooks resolve FIRST, against the whole line. A collision would be eaten
    // in silence and the address would simply never answer.
    const codes = new Set(CHEATS.map((c) => c.code.toLowerCase()));
    for (const def of PING_ADDRESSES) {
      for (const spelling of [def.address, ...(def.aliases ?? [])]) {
        expect(codes.has(`ping ${spelling}`.toLowerCase()), spelling).toBe(false);
        expect(codes.has(spelling.toLowerCase()), spelling).toBe(false);
      }
    }
  });
});

describe('reserved from the world', () => {
  it('collides with no hand-placed host', () => {
    // Not hypothetical. This assertion is what caught `darknet-void` holding
    // 0.0.0.0 — the [REDACTED] Node visible from the player's first boot,
    // authored for the same joke the catalog wanted to claim. A catalog entry
    // there would have hidden a real, discovered host behind a canned reply.
    // The gateway is 10.0.0.1 and the pool also holds 192.168.* addresses.
    for (const s of WORLD_SERVERS) {
      expect(PingEngine.isReserved(s.ip), `${s.name} ${s.ip}`).toBe(false);
    }
  });

  it('collides with no procgen host, across seeds', () => {
    for (let seed = 0; seed < 40; seed++) {
      const { newServers } = NetworkEngine.expandWorld({
        rating: 999,
        seedKey: `seed-${seed}`,
        existing: WORLD_SERVERS,
      });
      expect(newServers.length).toBeGreaterThan(0);
      for (const s of newServers) {
        expect(PingEngine.isReserved(s.ip), `seed ${seed}: ${s.id} ${s.ip}`).toBe(false);
      }
    }
  });

  it('recognises a padded spelling as the same reserved address', () => {
    expect(PingEngine.isReserved('008.008.008.008')).toBe(true);
    expect(PingEngine.isReserved('8.8.8.9')).toBe(false);
  });
});

describe('Tab completion cannot reach the channel', () => {
  it('offers no address trigger from any prefix of `ping`', () => {
    const byId = new Map(SHELL_EGGS.map((e) => [e.id, e]));
    for (let n = 1; n <= 'ping'.length; n++) {
      const { matches } = ShellEngine.candidates('ping'.slice(0, n), { mode: 'gateway' });
      for (const def of PING_ADDRESSES) {
        expect(matches).not.toContain(byId.get(def.eggId)!.trigger);
      }
    }
  });

  it('offers no address as a bare completion of its own digits', () => {
    for (const def of PING_ADDRESSES) {
      const { matches } = ShellEngine.candidates(def.address.slice(0, 3), { mode: 'gateway' });
      expect(matches).not.toContain(def.address);
    }
  });
});
