/**
 * The shell's own easter eggs, and the visual cues they fire.
 *
 * These are NOT the previous owner's debug hooks. He wired those; these came
 * with PHANTOM NODE OS, from whoever built it — the same way `joshua` "was
 * already in the firmware when he bought the box". Two authors, two registers,
 * two collections. The separation is load-bearing: a shell egg is free and can
 * never reach the honesty mark, GHOST_7's hostility, or the board mail.
 */

import type { CheatOrigin } from './cheat';
import type { FxCueId } from './fx';

/**
 * A catalog entry.
 *
 * Data, not code: adding an egg is one entry here and nothing else changes —
 * the same contract `data/cheats.ts` has held since Phase 5.15.
 */
export interface ShellEggDef {
  id: string;
  /**
   * The trigger as typed, matched against the WHOLE normalised line before the
   * shell tokenises. Multi-word triggers (`hack the planet`, `whois phantom`,
   * `cat /dev/urandom`) only work because of that, exactly as multi-word hook
   * codes do.
   */
  trigger: string;
  /** Other spellings that land the same egg. */
  aliases?: readonly string[];
  title: string;
  /** One line for the collection card — what this actually does. */
  summary: string;
  cue?: FxCueId;
  /**
   * The catalog's own answer.
   *
   * Absent for eggs whose trigger is a command the shell already answers
   * (`matrix`, `sudo`, `ping`, `neofetch`, `man`, `exit`, `uptime`, `rm`): those
   * keep their lines in the command switch, and this catalog contributes only
   * the cue and the collection record. Present for everything else.
   */
  response?: readonly string[];
  /** The reference behind it. The reason the collection is worth reading. */
  origin: CheatOrigin;
  /**
   * The trigger is a listed shell command, so Tab-completion finds it.
   *
   * Kept honest by test in both directions, because the collection tab's
   * "N of your missing eggs are reachable with Tab" footer is only a fair hint
   * if this flag matches what the completion arrays actually contain.
   */
  discoverable: boolean;
}
