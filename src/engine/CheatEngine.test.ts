import { describe, it, expect } from 'vitest';
import { CheatEngine, KONAMI_SEQUENCE, KONAMI_HOOK_ID } from './CheatEngine';
import { GATEWAY_COMMANDS, REMOTE_COMMANDS } from './ShellEngine';
import { CHEATS, cheatById } from '../data/cheats';
import type { CheatDef } from '../types/cheat';

describe('CheatEngine — resolution', () => {
  const anyHook = CHEATS[0]!;

  it('resolves a code exactly as typed', () => {
    expect(CheatEngine.resolve(anyHook.code)?.id).toBe(anyHook.id);
  });

  it('is case-insensitive', () => {
    expect(CheatEngine.resolve(anyHook.code.toUpperCase())?.id).toBe(anyHook.id);
  });

  it('tolerates surrounding whitespace', () => {
    expect(CheatEngine.resolve(`   ${anyHook.code}  `)?.id).toBe(anyHook.id);
  });

  it('collapses internal whitespace, so half-remembered spacing still lands', () => {
    // Asserted on the normaliser directly rather than through a catalog entry,
    // so it holds whether or not the catalog currently has a multi-word code.
    expect(CheatEngine.normalise('  show   ME  the money ')).toBe('show me the money');
  });

  it('resolves multi-word codes, which is why matching runs before tokenising', () => {
    const multi = CHEATS.find((c) => c.code.includes(' '));
    if (!multi) return; // catalog has none yet — the normaliser case above covers the rule
    expect(CheatEngine.resolve(multi.code.replace(/ /g, '   '))?.id).toBe(multi.id);
  });

  it('returns null for a non-code, so the shell can answer `command not found`', () => {
    expect(CheatEngine.resolve('definitely not a hook')).toBeNull();
    expect(CheatEngine.resolve('')).toBeNull();
    expect(CheatEngine.resolve('   ')).toBeNull();
  });

  it('matches the whole line, never a leading token', () => {
    // A code followed by arguments is NOT that code. Otherwise `xyzzy foo`
    // would fire the hook and swallow input the player meant as a command.
    expect(CheatEngine.resolve(`${anyHook.code} extra`)).toBeNull();
  });

  it('resolves against a supplied catalog, so the matcher is testable in isolation', () => {
    const fake: CheatDef[] = [{ ...anyHook, id: 'fake', code: 'zzz-not-real' }];
    expect(CheatEngine.resolve('zzz-not-real', fake)?.id).toBe('fake');
    expect(CheatEngine.resolve(anyHook.code, fake)).toBeNull();
  });
});

describe('CheatEngine — marks', () => {
  it('maps each class to the mark it earns', () => {
    expect(CheatEngine.markFor('cosmetic')).toBe('clean');
    expect(CheatEngine.markFor('comfort')).toBe('assisted');
    expect(CheatEngine.markFor('god')).toBe('compromised');
  });

  it('escalates', () => {
    expect(CheatEngine.escalateMark('clean', 'assisted')).toBe('assisted');
    expect(CheatEngine.escalateMark('assisted', 'compromised')).toBe('compromised');
    expect(CheatEngine.escalateMark('clean', 'compromised')).toBe('compromised');
  });

  it('never regresses — a run cannot be laundered by playing on', () => {
    expect(CheatEngine.escalateMark('compromised', 'assisted')).toBe('compromised');
    expect(CheatEngine.escalateMark('compromised', 'clean')).toBe('compromised');
    expect(CheatEngine.escalateMark('assisted', 'clean')).toBe('assisted');
  });

  it('a cosmetic hook leaves a clean save clean', () => {
    expect(CheatEngine.escalateMark('clean', CheatEngine.markFor('cosmetic'))).toBe('clean');
  });
});

describe('CheatEngine — effect windows', () => {
  it('is live until the tick it expires on', () => {
    expect(CheatEngine.isEffectLive(100, 99)).toBe(true);
    expect(CheatEngine.isEffectLive(100, 100)).toBe(false);
    expect(CheatEngine.isEffectLive(100, 101)).toBe(false);
  });

  it('treats null as never armed', () => {
    expect(CheatEngine.isEffectLive(null, 0)).toBe(false);
    expect(CheatEngine.remainingTicks(null, 0)).toBe(0);
  });

  it('reports the remaining ticks, floored at zero', () => {
    expect(CheatEngine.remainingTicks(100, 90)).toBe(10);
    expect(CheatEngine.remainingTicks(100, 100)).toBe(0);
    expect(CheatEngine.remainingTicks(100, 140)).toBe(0);
  });

  it('survives a clock that jumps by more than one tick', () => {
    // The clock advances by `speed`, not by 1. A window that only closed on an
    // exact match would never close at 4×.
    expect(CheatEngine.isEffectLive(100, 96)).toBe(true);
    expect(CheatEngine.isEffectLive(100, 104)).toBe(false);
  });
});

describe('cheat catalog — integrity', () => {
  it('has unique ids', () => {
    const ids = CHEATS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has unique normalised codes', () => {
    const codes = CHEATS.map((c) => CheatEngine.normalise(c.code));
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('no code shadows a shell command', () => {
    // The shell already answers `matrix`, `hack`, `ping` and `konami`. A hook
    // taking one of those names would silently eat the command, because the
    // hook resolves first.
    const commands = new Set([...GATEWAY_COMMANDS, ...REMOTE_COMMANDS]);
    const collisions = CHEATS.filter((c) => commands.has(CheatEngine.normalise(c.code)));
    expect(collisions.map((c) => c.code)).toEqual([]);
  });

  it('carries a complete, checkable origin for every hook', () => {
    for (const c of CHEATS) {
      expect(c.origin.game.length, c.id).toBeGreaterThan(0);
      expect(c.origin.studio.length, c.id).toBeGreaterThan(0);
      expect(c.origin.year, c.id).toBeGreaterThan(1960);
      expect(c.origin.year, c.id).toBeLessThanOrEqual(new Date().getFullYear());
      // The note is the reason the collection is worth reading. A stub is worse
      // than nothing, so hold it to a real length.
      expect(c.origin.note.length, c.id).toBeGreaterThan(80);
    }
  });

  it('gives every hook in-voice shell output', () => {
    for (const c of CHEATS) {
      expect(c.response.length, c.id).toBeGreaterThan(0);
      expect(c.title.length, c.id).toBeGreaterThan(0);
    }
  });

  it('no hint contains the code it hints at', () => {
    // The design rule, stated as a test. The remembering is the puzzle; a hint
    // that spells out its answer has deleted the feature it belongs to.
    for (const c of CHEATS) {
      const code = CheatEngine.normalise(c.code);
      for (const hint of c.hints) {
        expect(CheatEngine.normalise(hint).includes(code), `${c.id}: "${hint}"`).toBe(false);
      }
    }
  });

  it('no hint leaks another hook\'s code either', () => {
    const codes = CHEATS.map((c) => CheatEngine.normalise(c.code));
    for (const c of CHEATS) {
      for (const hint of c.hints) {
        const text = CheatEngine.normalise(hint);
        for (const code of codes) {
          expect(text.includes(code), `${c.id} leaks "${code}"`).toBe(false);
        }
      }
    }
  });

  it('covers all three classes, so the pricing model is exercised', () => {
    const classes = new Set(CHEATS.map((c) => c.class));
    expect(classes.has('cosmetic')).toBe(true);
    expect(classes.has('comfort')).toBe(true);
    expect(classes.has('god')).toBe(true);
  });

  it('looks up by id', () => {
    expect(cheatById(CHEATS[0]!.id)?.code).toBe(CHEATS[0]!.code);
    expect(cheatById('no-such-hook')).toBeUndefined();
  });
});

describe('CheatEngine — how a mark is written', () => {
  it('says nothing at all for a clean run', () => {
    // The absence IS the honest state. Badging it "CLEAN" would turn a quiet
    // default into a boast.
    expect(CheatEngine.markLabel('clean')).toBeNull();
    expect(CheatEngine.markLabel(undefined)).toBeNull();
  });

  it('names the two marks that were earned', () => {
    expect(CheatEngine.markLabel('assisted')).toMatch(/ASSISTED/);
    expect(CheatEngine.markLabel('compromised')).toMatch(/COMPROMISED/);
  });
});

describe('CheatEngine — how a hook is described in the collection', () => {
  it('describes every effect in the catalogue', () => {
    // A blank cell in the museum is worse than no museum. The exhaustive
    // switch makes this a compile-time guarantee; this pins it at runtime.
    for (const c of CHEATS) {
      const summary = CheatEngine.effectSummary(c.effect);
      expect(summary, c.id).toBeTruthy();
      expect(summary.length, c.id).toBeGreaterThan(4);
    }
  });

  it('quotes the actual numbers rather than a vague promise', () => {
    const money = CHEATS.find(
      (c): c is CheatDef & { effect: { kind: 'credits'; amount: number } } =>
        c.effect.kind === 'credits',
    )!;
    expect(CheatEngine.effectSummary(money.effect)).toContain(
      money.effect.amount.toLocaleString(),
    );
  });
});

describe('CheatEngine — the Konami sequence', () => {
  const enter = (keys: string[]) =>
    keys.reduce<string[]>((buf, k) => CheatEngine.pushSequenceKey(buf, k), []);

  const FULL = [
    'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown',
    'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a',
  ];

  it('lands on the sequence', () => {
    expect(CheatEngine.isKonami(enter(FULL))).toBe(true);
  });

  it('is case-insensitive on the letters', () => {
    expect(CheatEngine.isKonami(enter([...FULL.slice(0, 8), 'B', 'A']))).toBe(true);
  });

  it('does nothing on a partial sequence', () => {
    expect(CheatEngine.isKonami(enter(FULL.slice(0, 9)))).toBe(false);
    expect(CheatEngine.isKonami([])).toBe(false);
  });

  it('does nothing on a wrong sequence', () => {
    expect(CheatEngine.isKonami(enter([...FULL.slice(0, 8), 'a', 'b']))).toBe(false);
  });

  it('forgives a stray key before the run — the window shifts it out', () => {
    // The classic reset-on-mismatch matcher fails here: one nervous extra
    // press and the player has to start over. Same match, kinder input.
    expect(CheatEngine.isKonami(enter(['x', 'Enter', ...FULL]))).toBe(true);
    expect(CheatEngine.isKonami(enter(['ArrowUp', ...FULL]))).toBe(true);
  });

  it('an interruption mid-run breaks it, and a clean re-run still lands', () => {
    const broken = enter([...FULL.slice(0, 5), 'Escape', ...FULL.slice(5)]);
    expect(CheatEngine.isKonami(broken)).toBe(false);

    const recovered = FULL.reduce(
      (buf, k) => CheatEngine.pushSequenceKey(buf, k),
      broken,
    );
    expect(CheatEngine.isKonami(recovered)).toBe(true);
  });

  it('the buffer never grows past the sequence length', () => {
    const long = enter(Array.from({ length: 200 }, () => 'ArrowUp'));
    expect(long).toHaveLength(KONAMI_SEQUENCE.length);
  });

  it('the sequence has a catalogue entry, reachable by its typed form too', () => {
    // One hook, two ways in — the mobile shell has no arrow keys.
    const hook = cheatById(KONAMI_HOOK_ID);
    expect(hook).toBeDefined();
    expect(CheatEngine.resolve(hook!.code)?.id).toBe(KONAMI_HOOK_ID);
  });
});
