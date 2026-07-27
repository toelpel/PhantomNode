/**
 * The FX bus vocabulary.
 *
 * Its own module because BOTH catalogs reach for it — the shell's eggs and the
 * previous owner's debug hooks — and routing the hook type through the egg type
 * to get at it would put a cycle between two files that have nothing to say to
 * each other.
 */

/**
 * Where a cue draws.
 *
 * `screen` cues are rendered by the FxLayer, over the whole shell. `terminal`
 * cues are rendered by the Terminal itself, because they change how the shell
 * behaves rather than what the desktop looks like — masked input and a live
 * process table are not things an overlay can do from outside.
 */
export type FxScope = 'screen' | 'terminal';

/** Every cue in the game, by id. The catalog names one of these or nothing. */
export type FxCueId =
  // ── shell eggs, screen ──
  | 'degauss'
  | 'digital_rain'
  | 'wipe'
  | 'no_exit'
  | 'planet'
  | 'em_leak'
  | 'grid_tilt'
  | 'scan_in'
  | 'one_up'
  | 'locomotive'
  | 'defrag'
  | 'pitch_black'
  | 'source_wall'
  | 'urandom'
  | 'handshake'
  | 'thermonuclear'
  // ── shell eggs, terminal ──
  | 'asterisks'
  | 'ping_stream'
  | 'procmon'
  | 'whois_takeover'
  // ── the previous owner's hooks, retrofitted ──
  | 'one_pixel'
  | 'wopr'
  | 'fog_lift'
  | 'arsenal'
  | 'payday'
  | 'clock_spin'
  | 'trace_freeze';

/**
 * A cue as the engine hands it out.
 *
 * `durationMs` is wall-clock **milliseconds**, never ticks. These are theatre,
 * and theatre that gets shorter when the player sets the clock to 4× is a bug
 * wearing a feature's clothes.
 */
export interface FxCue {
  id: FxCueId;
  scope: FxScope;
  durationMs: number;
  /**
   * Another cue cannot cut this one short. Only the wipe and the takeover carry
   * it — an effect that eats the screen and is then replaced halfway through
   * reads as a rendering fault rather than as a joke.
   *
   * This is about *cue* collisions. A player keypress still ends it, except for
   * the one cue that also sets `holdsKeyboard`.
   */
  uninterruptible?: boolean;
  /**
   * The player cannot end this one early. Exactly one cue has it, and it is the
   * whole point of that cue. System events (a hack starting, a trace warning,
   * an intrusion) still cancel it — the exception is to *player* interrupts
   * only, never to the ones that protect the run.
   */
  holdsKeyboard?: boolean;
  /** Needs a windowed desktop; degrades to text on the mobile shell. */
  desktopOnly?: boolean;
}

/** What `eligible` decided to do with a cue. */
export type FxVerdict =
  /** Draw it. */
  | 'play'
  /** Refuse the visual; the caller prints the text response instead. */
  | 'text'
  /** Refuse both. Reserved for the middle of a breach. */
  | 'drop';

/** The frame `eligible` grades against. Built by the caller, never read here. */
export interface FxContext {
  /** Current hack phase, or null/idle when the player is on the desktop. */
  hackPhase: string | null | undefined;
  reducedMotion: boolean;
  /** The screen-effects setting. Independent of reduced motion. */
  screenEffects: boolean;
  mobile: boolean;
}
