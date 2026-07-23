/**
 * The previous owner's debug hooks.
 *
 * These are never called "cheats" in a player-facing string. The fiction is
 * that the man who owned this gateway before you left undocumented entry points
 * in the firmware and named them after the codes he grew up with, because he
 * was that kind of person. `.phantom` on the gateway has been telling the
 * player there are hooks in the machine since Phase 2; this is them.
 */

// One FX bus, two catalogs. Hooks and shell eggs stay visually distinct by
// which cues they reach for, not by having separate machinery.
import type { FxCueId } from './fx';

/**
 * What a hook costs.
 *
 * The class is the entire pricing model. Cosmetic hooks are jokes and are free.
 * Comfort and god hooks mark the save — softly: the mark disables nothing, it
 * is honest bookkeeping so the player owns the choice rather than being
 * punished for it.
 */
export type CheatClass = 'cosmetic' | 'comfort' | 'god';

/**
 * The save's honesty mark. Escalates only, never walks back — playing on
 * cannot launder it.
 */
export type SaveMark = 'clean' | 'assisted' | 'compromised';

/**
 * What a hook does, as a descriptor.
 *
 * The engine returns one of these and applies nothing. Turning a descriptor
 * into a mutation happens in exactly one place in the store layer, which is
 * what keeps `src/engine` free of store writes (House Rules).
 *
 * The union is deliberately grown in lockstep with that dispatcher, never
 * ahead of it. Its switch is exhaustive, so a kind added here without a
 * matching mutation is a compile error rather than a catalog entry that
 * silently does nothing.
 */
export type CheatEffect =
  /** Pure joke. Prints and nothing else. */
  | { kind: 'cosmetic' }
  | { kind: 'credits'; amount: number }
  /** Clears heat and pays, the way it did at home. */
  | { kind: 'heat_wipe'; amount: number }
  /** Lifts the discovery fog off the whole world. */
  | { kind: 'reveal_map' }
  | { kind: 'clock_speed'; speed: number }
  /** Every tool in the catalog, at once. */
  | { kind: 'full_loadout' }
  /** The trace stops climbing for a bounded window of in-game ticks. */
  | { kind: 'trace_immunity'; ticks: number }
  /** One security layer off the next breach. The surgical one. */
  | { kind: 'skip_layer' }
  /** Survive one gateway seizure. Buys a second chance, not safety. */
  | { kind: 'extra_life' };

/**
 * Where a code comes from. The fun fact is the point of the collection, so the
 * record is deliberately checkable — a game, a year, a studio — rather than
 * vibes. Notes are paraphrased prose; nothing is quoted from source material
 * and no logo or image ships (§10, ADR-0001).
 */
export interface CheatOrigin {
  game: string;
  year: number;
  studio: string;
  /** The story. This is what makes the collection worth reading. */
  note: string;
}

export interface CheatDef {
  id: string;
  /**
   * The code as typed. Matched against the whole normalised input line, which
   * is what lets multi-word codes exist at all — the shell tokenises on
   * whitespace and would otherwise read `impulse 101` as the command `impulse`.
   */
  code: string;
  class: CheatClass;
  title: string;
  effect: CheatEffect;
  origin: CheatOrigin;
  /**
   * In-voice shell output when the hook fires. The previous owner's debug
   * output — not a UI message. The fiction has to hold at the moment of use,
   * which is the moment the player is paying most attention.
   */
  response: string[];
  /**
   * Suggestive nudges seeded into the world. A hint gestures at a code and
   * NEVER contains one: the work of remembering is the puzzle, and handing over
   * the answer would delete it. Enforced by test over the whole catalog.
   */
  hints: string[];
  /**
   * A visual cue to play when the hook lands.
   *
   * The one field the FX bus added to this type. Everything else about a hook —
   * the class, the mark, the provocation, the board mail — is untouched: a hook
   * with a picture costs exactly what it cost without one.
   */
  fx?: FxCueId;
}

/** What the store did with a landed hook, so the shell can report honestly. */
export interface CheatOutcome {
  /** False when a timed effect was already running and was not re-armed. */
  applied: boolean;
  /** Extra line for the shell — e.g. remaining duration on a re-invoke. */
  note?: string;
}
