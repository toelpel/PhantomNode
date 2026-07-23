/**
 * Resolution for the previous owner's debug hooks.
 *
 * Pure by design and by rule: this module matches an input line to a catalog
 * entry and answers questions about durations. It applies nothing. Turning a
 * `CheatEffect` descriptor into a mutation happens in `cheatStore`, which is
 * the single place a hook touches the world.
 *
 * The one structural decision worth stating: resolution runs against the
 * **whole normalised line**, before the shell tokenises it. `impulse 101`,
 * `power overwhelming` and `show me the money` are codes with spaces in them,
 * and a tokenising resolver would read the first as the command `impulse` with
 * the argument `101` and never find it. This is why the hook sits at the top of
 * `ShellEngine.run` rather than inside its switch.
 */

import type { CheatClass, CheatDef, CheatEffect, SaveMark } from '../types/cheat';
import { CHEATS } from '../data/cheats';

/** Marks in escalation order. A save only ever moves right along this. */
const MARK_ORDER: readonly SaveMark[] = ['clean', 'assisted', 'compromised'];

const MARK_FOR_CLASS: Record<CheatClass, SaveMark> = {
  cosmetic: 'clean',
  comfort: 'assisted',
  god: 'compromised',
};

/**
 * The one hook that is a sequence rather than a word, in `KeyboardEvent.key`
 * form. The desktop listens for these; the mobile shell takes the typed form
 * from the catalog, since a touch device has no arrow keys. One hook, two ways
 * in, and both land on the same catalog entry.
 */
export const KONAMI_SEQUENCE: readonly string[] = [
  'arrowup',
  'arrowup',
  'arrowdown',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'arrowleft',
  'arrowright',
  'b',
  'a',
];

/** Catalog id the sequence lands on. Shared by both input paths. */
export const KONAMI_HOOK_ID = 'konami';

/**
 * Which hooks the player has yet to find, as a module-level snapshot.
 *
 * The hint layer needs this so it never nudges toward something already
 * collected, and it is published rather than imported for one reason: the file
 * system would otherwise have to reach into `cheatStore`, which reaches into
 * `gameStore`, which already reaches back into the file system. Same pattern
 * `settings.ts` uses for reduced-motion and default speed — a snapshot the
 * store pushes, so consumers read a plain value.
 *
 * Defaults to "all of them", which is the correct answer for a fresh run and a
 * harmless one anywhere else.
 */
let undiscoveredHooksSnapshot: readonly string[] | null = null;

export function setUndiscoveredHooks(ids: readonly string[]): void {
  undiscoveredHooksSnapshot = [...ids];
}

export function getUndiscoveredHooks(allIds: readonly string[]): readonly string[] {
  if (undiscoveredHooksSnapshot === null) return allIds;
  // If the player has found everything, fall back to the full set rather than
  // going silent — a world with no hints in it reads as a broken world, and a
  // nudge toward something you already own is only a wink.
  return undiscoveredHooksSnapshot.length > 0 ? undiscoveredHooksSnapshot : allIds;
}

const MARK_LABEL: Record<SaveMark, string | null> = {
  clean: null,
  assisted: '◇ ASSISTED',
  compromised: '◆ COMPROMISED',
};

export const CheatEngine = {
  /**
   * Lower-case, trim, collapse internal runs of whitespace. `IDDQD`,
   * `  iddqd  ` and `show   me  the money` all have to land — a player
   * half-remembering a code from 1998 should not also have to get the spacing
   * right.
   */
  normalise(input: string): string {
    return input.trim().toLowerCase().replace(/\s+/g, ' ');
  },

  /**
   * Match a raw input line to a hook, or null.
   *
   * Null is the important return value: it is what lets the shell fall through
   * to its ordinary `command not found`, so a near-miss is indistinguishable
   * from nonsense and the guessing stays honest.
   */
  resolve(input: string, catalog: readonly CheatDef[] = CHEATS): CheatDef | null {
    const line = this.normalise(input);
    if (!line) return null;
    return catalog.find((c) => this.normalise(c.code) === line) ?? null;
  },

  /** The mark a class earns. Cosmetic hooks earn none. */
  markFor(cls: CheatClass): SaveMark {
    return MARK_FOR_CLASS[cls];
  },

  /**
   * How a mark is written, wherever it is stated. Lives here rather than in a
   * component so the load list, the trophy case and the shell cannot drift
   * apart in wording — and so the shell can read it without pulling a `.tsx`
   * into the engine's module graph.
   *
   * A clean run returns null and renders nothing. The absence IS the honest
   * state; badging it "CLEAN" would turn a quiet default into a boast.
   */
  markLabel(mark: SaveMark | undefined): string | null {
    return MARK_LABEL[mark ?? 'clean'];
  },

  /**
   * Escalate a mark, never regress. `compromised` is terminal: a player who
   * takes the god hooks and then only ever takes comfort ones stays
   * compromised, because the run already happened.
   */
  escalateMark(current: SaveMark, next: SaveMark): SaveMark {
    return MARK_ORDER.indexOf(next) > MARK_ORDER.indexOf(current) ? next : current;
  },

  /**
   * One line describing what a hook does, for the collection.
   *
   * Pure and exhaustive, so a new effect kind cannot ship as a blank cell in
   * the museum — the same guarantee the store's dispatcher gives on the
   * mutation side.
   */
  effectSummary(effect: CheatEffect): string {
    switch (effect.kind) {
      case 'cosmetic':
        return 'nothing. that is the joke.';
      case 'credits':
        return `¢${effect.amount.toLocaleString()}, on the spot`;
      case 'heat_wipe':
        return `heat to zero, plus ¢${effect.amount.toLocaleString()}`;
      case 'reveal_map':
        return 'every host on the wire, scanner or no scanner';
      case 'clock_speed':
        return `the clock runs at ${effect.speed}×`;
      case 'full_loadout':
        return 'every tool in the catalogue, installed';
      case 'trace_immunity':
        return `the trace stops climbing for ${effect.ticks} ticks`;
      case 'skip_layer':
        return 'one security layer off the next breach';
      case 'extra_life':
        return 'survive one gateway seizure';
    }
  },

  /**
   * Is a timed effect still running?
   *
   * Absolute `untilTick` compared directly — never a modulo schedule. The clock
   * advances by `speed`, not by 1, so `tick % N === 0` silently drops events at
   * anything above 1× (CLAUDE.md, Known gaps). A comparison has no such hole.
   */
  isEffectLive(untilTick: number | null, tick: number): boolean {
    return untilTick !== null && tick < untilTick;
  },

  /** Ticks left on a live effect; 0 once it has lapsed. */
  remainingTicks(untilTick: number | null, tick: number): number {
    if (!this.isEffectLive(untilTick, tick)) return 0;
    return Math.max(0, (untilTick as number) - tick);
  },

  /**
   * Roll a key into the sequence buffer.
   *
   * A rolling window rather than an index that resets on mismatch. The classic
   * implementation fails on `↑↑↑↓↓←→←→ba` — one nervous extra press and you
   * have to start over — where a window simply shifts the stray key out. It is
   * the same match, and it forgives the way the input is actually performed.
   */
  pushSequenceKey(buffer: readonly string[], key: string): string[] {
    return [...buffer, key.toLowerCase()].slice(-KONAMI_SEQUENCE.length);
  },

  /** Has the buffer landed on the sequence? */
  isKonami(buffer: readonly string[]): boolean {
    return (
      buffer.length === KONAMI_SEQUENCE.length &&
      KONAMI_SEQUENCE.every((k, i) => buffer[i] === k)
    );
  },
};
