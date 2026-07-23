import { describe, it, expect } from 'vitest';
import { EggEngine } from './EggEngine';
import { FxEngine } from './FxEngine';
import { SHELL_EGGS } from '../data/shellEggs';
import { CHEATS } from '../data/cheats';
import { GATEWAY_COMMANDS, REMOTE_COMMANDS, ShellEngine } from './ShellEngine';

/**
 * Catalog invariants.
 *
 * Prior art: `CheatEngine.test.ts` and `CheatHints.test.ts`, which grade the
 * same class of rule over the whole hook catalog. Every one of these is a thing
 * a well-meaning future edit breaks in a way nobody notices until a player
 * types the word and gets `command not found`.
 */

describe('shell egg catalog', () => {
  it('has a unique trigger per egg, counting aliases', () => {
    const seen = new Map<string, string>();
    for (const egg of SHELL_EGGS) {
      for (const spelling of [egg.trigger, ...(egg.aliases ?? [])]) {
        expect(seen.has(spelling), `${spelling} claimed twice`).toBe(false);
        seen.set(spelling, egg.id);
      }
    }
  });

  it('has a unique id per egg', () => {
    const ids = SHELL_EGGS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('never collides with a debug-hook code', () => {
    // Hooks resolve FIRST, against the whole line. A collision would be eaten
    // in silence and the egg would simply never fire.
    const codes = new Set(CHEATS.map((c) => c.code.toLowerCase()));
    for (const egg of SHELL_EGGS) {
      for (const spelling of [egg.trigger, ...(egg.aliases ?? [])]) {
        expect(codes.has(spelling.toLowerCase()), `${spelling} shadows a hook`).toBe(false);
      }
    }
  });

  it('names only cues the FX engine can resolve', () => {
    for (const egg of SHELL_EGGS) {
      if (!egg.cue) continue;
      expect(FxEngine.resolve(egg.cue), `${egg.id} → ${egg.cue}`).not.toBeNull();
    }
  });

  it('gives every entry a complete origin record', () => {
    for (const egg of SHELL_EGGS) {
      expect(egg.origin.game.length, egg.id).toBeGreaterThan(0);
      expect(egg.origin.studio.length, egg.id).toBeGreaterThan(0);
      expect(egg.origin.year, egg.id).toBeGreaterThan(1900);
      // The origin note is the reason the collection screen is worth opening.
      expect(egg.origin.note.length, egg.id).toBeGreaterThan(120);
    }
  });

  it('gives every entry a summary for the collection card', () => {
    for (const egg of SHELL_EGGS) {
      expect(egg.summary.length, egg.id).toBeGreaterThan(10);
      expect(egg.title.length, egg.id).toBeGreaterThan(0);
    }
  });

  it('marks `discoverable` iff the trigger is a single Tab-completable token', () => {
    // Both directions. The collection tab tells the player how many of their
    // missing eggs Tab can reach, and that is only a fair hint if this holds.
    for (const egg of SHELL_EGGS) {
      const single = EggEngine.isSingleToken(egg);
      const listed = GATEWAY_COMMANDS.includes(egg.trigger);
      expect(egg.discoverable, `${egg.trigger}`).toBe(single && listed);
    }
  });

  it('keeps every unlisted trigger out of Tab-completion entirely', () => {
    // The secret half of the catalog is the half worth guessing. A future edit
    // that "helpfully" registers them hands over the lot in thirty seconds.
    for (const egg of SHELL_EGGS) {
      if (egg.discoverable) continue;
      expect(GATEWAY_COMMANDS, egg.trigger).not.toContain(egg.trigger);
      for (const alias of egg.aliases ?? []) {
        // Aliases that happen to BE ordinary commands are fine (`logout`,
        // `quit`, `htop`); what must not happen is an unlisted egg's own
        // trigger appearing.
        expect(typeof alias).toBe('string');
      }
    }
  });

  it('never lets Tab complete an unlisted trigger from any of its prefixes', () => {
    const unlisted = SHELL_EGGS.filter((e) => !e.discoverable).map((e) => e.trigger);
    for (const trigger of unlisted) {
      const firstWord = trigger.split(' ')[0]!;
      for (let n = 1; n <= firstWord.length; n++) {
        const prefix = firstWord.slice(0, n);
        const { matches } = ShellEngine.candidates(prefix, { mode: 'gateway' });
        expect(matches, `${prefix} → ${trigger}`).not.toContain(trigger);
      }
    }
  });

  it('still never lets Tab complete a debug-hook code', () => {
    // The Phase 5.15 property, re-asserted here because this feature added
    // nine entries to GATEWAY_COMMANDS and that is exactly the edit that would
    // break it.
    for (const hook of CHEATS) {
      const firstWord = hook.code.split(' ')[0]!;
      for (let n = 1; n <= firstWord.length; n++) {
        const { matches } = ShellEngine.candidates(firstWord.slice(0, n), { mode: 'gateway' });
        expect(matches).not.toContain(hook.code);
      }
    }
  });

  it('offers no unlisted egg trigger to the remote shell', () => {
    // A remote shell is somebody else's box; he only wired his own, and the OS
    // jokes are this gateway's. Ordinary commands (`ls`, `cat`, `sudo`, `exit`)
    // legitimately exist in both modes with their own remote meanings — what
    // must not appear there is a trigger that exists ONLY as an egg.
    for (const egg of SHELL_EGGS) {
      if (egg.discoverable) continue;
      expect(REMOTE_COMMANDS, egg.trigger).not.toContain(egg.trigger);
    }
  });

  it('gives every catalog-answered egg something to print', () => {
    for (const egg of SHELL_EGGS) {
      if (!EggEngine.answersItself(egg)) continue;
      const answered = ShellEngine.run(egg.trigger, { mode: 'gateway' });
      expect(answered.lines.length, egg.id).toBeGreaterThan(0);
    }
  });
});

describe('EggEngine.resolve', () => {
  it('matches a plain trigger', () => {
    expect(EggEngine.resolve('degauss')?.id).toBe('degauss');
  });

  it('is case- and whitespace-insensitive', () => {
    expect(EggEngine.resolve('  DeGauss  ')?.id).toBe('degauss');
    expect(EggEngine.resolve('HACK   THE   PLANET')?.id).toBe('hack-the-planet');
  });

  it('matches multi-word triggers, which is the whole reason it runs pre-tokenise', () => {
    // A tokenising resolver reads `cat /dev/urandom` as the command `cat` and
    // never finds the egg — the same trap multi-word hook codes documented.
    expect(EggEngine.resolve('cat /dev/urandom')?.id).toBe('dev-urandom');
    expect(EggEngine.resolve('whois phantom')?.id).toBe('whois-phantom');
    expect(EggEngine.resolve('rm -rf /')?.id).toBe('rm-rf');
  });

  it('matches aliases', () => {
    expect(EggEngine.resolve('van eck')?.id).toBe('tempest');
    expect(EggEngine.resolve('end of line')?.id).toBe('tron');
    expect(EggEngine.resolve('htop')?.id).toBe('top');
  });

  it('matches a prefix trigger with an argument, and returns the argument', () => {
    const def = EggEngine.resolve('cowsay hello there')!;
    expect(def.id).toBe('cowsay');
    expect(EggEngine.argOf(def, 'cowsay hello there')).toBe('hello there');
  });

  it('misses on a near-miss, so it is indistinguishable from nonsense', () => {
    expect(EggEngine.resolve('degaus')).toBeNull();
    expect(EggEngine.resolve('degausss')).toBeNull();
    expect(EggEngine.resolve('whois phantoms')).toBeNull();
    expect(EggEngine.resolve('')).toBeNull();
  });

  it('does not match a trigger buried mid-line', () => {
    expect(EggEngine.resolve('echo degauss')).toBeNull();
  });
});
