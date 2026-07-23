/**
 * Shell-egg resolution.
 *
 * Pure. Matches a typed line against the catalog and answers questions about
 * it; applies nothing. The store layer records the discovery and the FX bus
 * draws the cue — this module only decides *which* egg, if any, the player just
 * typed.
 *
 * Matching runs against the WHOLE normalised line, before the shell tokenises,
 * for the same reason hook codes do: `cat /dev/urandom`, `hack the planet` and
 * `whois phantom` are triggers with spaces in them, and a tokenising resolver
 * reads the first as the command `cat` and never finds it.
 */

import { SHELL_EGGS } from '../data/shellEggs';
import type { ShellEggDef } from '../types/shellEgg';

/** Triggers that take an argument, so the line only has to start with them. */
const PREFIX_TRIGGERS = new Set(['cowsay']);

/**
 * Catalog-answered eggs that carry no static `response`, because their answer
 * reads the live run: a process table, a fortune, a cow with your text in it,
 * a registry record. They are answered by the shell rather than by the catalog
 * prose, but they are still *catalog* eggs — no command switch case exists for
 * any of them.
 */
const LIVE_ANSWERS = new Set(['top', 'cowsay', 'fortune', 'whois-phantom']);

/**
 * Lowercase, collapse runs of whitespace, trim. Deliberately conservative: it
 * does not strip punctuation, because `rm -rf /` needs its slash and `ps aux`
 * needs its space.
 */
export function normaliseLine(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Every spelling that lands a given egg. */
function spellings(def: ShellEggDef): string[] {
  return [def.trigger, ...(def.aliases ?? [])];
}

export const EggEngine = {
  normalise: normaliseLine,

  /**
   * The egg the player just typed, or null.
   *
   * A miss returns null and the caller falls through to the ordinary command
   * switch, so an unrecognised near-miss is answered with `command not found`
   * and cannot be told apart from nonsense — the same property the hooks have.
   */
  resolve(input: string): ShellEggDef | null {
    const line = normaliseLine(input);
    if (!line) return null;
    for (const def of SHELL_EGGS) {
      for (const spelling of spellings(def)) {
        if (line === spelling) return def;
        if (PREFIX_TRIGGERS.has(spelling) && line.startsWith(spelling + ' ')) {
          return def;
        }
      }
    }
    return null;
  },

  /**
   * Eggs the catalog answers itself — the ones whose trigger is not already a
   * command the shell handles. The rest keep their lines in the command switch
   * and take only a cue and a collection record from the catalog.
   */
  answersItself(def: ShellEggDef): boolean {
    return !!def.response || LIVE_ANSWERS.has(def.id);
  },

  byId(id: string): ShellEggDef | undefined {
    return SHELL_EGGS.find((e) => e.id === id);
  },

  /**
   * Single-token triggers only.
   *
   * This is what `discoverable` means and the test grades against it: Tab
   * completion offers whole commands, so `rm -rf /` is not Tab-reachable even
   * though `rm` is. Claiming otherwise would make the collection tab's
   * "N reachable with Tab" footer a lie.
   */
  isSingleToken(def: ShellEggDef): boolean {
    return !def.trigger.includes(' ');
  },

  /** The argument portion of a prefix-triggered line (`cowsay <this>`). */
  argOf(def: ShellEggDef, input: string): string {
    const line = normaliseLine(input);
    for (const spelling of spellings(def)) {
      if (line.startsWith(spelling + ' ')) return input.trim().slice(spelling.length + 1);
    }
    return '';
  },
};
