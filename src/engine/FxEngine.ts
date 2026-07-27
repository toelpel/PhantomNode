/**
 * The FX bus.
 *
 * Pure, React-free, store-free (House Rules). It owns the three rules that are
 * easy to break by accident and impossible to notice once broken:
 *
 *   1. **Nothing draws during a breach.** A joke that blinds the player while
 *      the trace climbs is a bug with a punchline.
 *   2. **Reduced motion costs the theatre, never the content.** Every cue has a
 *      text answer behind it, and refusing the visual must still answer.
 *   3. **Durations are wall-clock.** The game clock advances by `speed`; a cue
 *      measured in ticks would get shorter the moment a player pressed 4×.
 *
 * The layer that renders cues makes no decisions. It asks here.
 */

import type { FxContext, FxCue, FxCueId, FxVerdict } from '../types/fx';

/** Hack phases during which the player is mid-breach and owns the screen. */
const LIVE_HACK_PHASES = new Set([
  'connecting',
  'proxies',
  'password',
  'access',
  'cleaning',
]);

/**
 * The cue table.
 *
 * Durations are tuned as theatre, not as data: long enough to register, short
 * enough that a player who has seen it twenty times does not resent it. Nothing
 * runs past four seconds except the two that are *about* their own length.
 */
const CUES: Record<FxCueId, Omit<FxCue, 'id'>> = {
  // ── screen ──
  degauss: { scope: 'screen', durationMs: 1400 },
  digital_rain: { scope: 'screen', durationMs: 6000 },
  // Uninterruptible-by-cue: a wipe that another effect replaces halfway reads
  // as the renderer failing rather than as the shell eating itself.
  // Long, and deliberately so. The first cut ran 4.2s and the paths scrolled
  // past faster than they could be read, which meant the bluff never had a
  // moment to land — 'filesystem intact' arrived before anyone had time to
  // wonder. The dread is the product here, and dread needs seconds.
  wipe: { scope: 'screen', durationMs: 9500, uninterruptible: true },
  no_exit: { scope: 'screen', durationMs: 4200, desktopOnly: true },
  planet: { scope: 'screen', durationMs: 6000 },
  em_leak: { scope: 'screen', durationMs: 8000 },
  grid_tilt: { scope: 'screen', durationMs: 8000, desktopOnly: true },
  scan_in: { scope: 'screen', durationMs: 1800 },
  one_up: { scope: 'screen', durationMs: 2200 },
  locomotive: { scope: 'screen', durationMs: 6500, desktopOnly: true },
  defrag: { scope: 'screen', durationMs: 9000 },
  pitch_black: { scope: 'screen', durationMs: 6500 },
  source_wall: { scope: 'screen', durationMs: 6500 },
  urandom: { scope: 'screen', durationMs: 3000 },
  handshake: { scope: 'screen', durationMs: 2600 },
  thermonuclear: { scope: 'screen', durationMs: 9500 },

  // ── terminal ──
  asterisks: { scope: 'terminal', durationMs: 10000 },
  // `ping` prints its replies one line at a time, the way a real one does.
  // Arriving all at once made the rising latency — the whole setup for the
  // ttl=0 reply — something you read rather than something you watched.
  ping_stream: { scope: 'terminal', durationMs: 5200 },
  procmon: { scope: 'terminal', durationMs: 9000 },
  // `whois phantom` — the takeover. The one cue that takes the keyboard, named
  // for the single egg it serves so the exception is scoped to it and nothing
  // else can reach for it. The machine answers this record itself, slowly, and
  // will not be hurried; a player keypress is refused (holdsKeyboard), and only
  // a system event (a hack starting, an intrusion) cancels it. Capped
  // independently of its own animation, so a stall can never become a lockout.
  whois_takeover: {
    scope: 'terminal',
    durationMs: 11000,
    uninterruptible: true,
    holdsKeyboard: true,
  },

  // ── the previous owner's hooks ──
  one_pixel: { scope: 'screen', durationMs: 220 },
  wopr: { scope: 'screen', durationMs: 5200 },
  fog_lift: { scope: 'screen', durationMs: 3000 },
  arsenal: { scope: 'screen', durationMs: 2800 },
  payday: { scope: 'screen', durationMs: 3000 },
  clock_spin: { scope: 'screen', durationMs: 2400 },
  trace_freeze: { scope: 'screen', durationMs: 2600 },
};

/**
 * Hard ceiling on how long any cue may hold the keyboard, enforced by the
 * layer independently of the cue's own animation. `whois_takeover` is the only
 * cue this can bite, and it exists so a stalled animation degrades to "that was
 * a bit long" instead of "I cannot type any more".
 */
export const KEYBOARD_HOLD_CAP_MS = 12000;

export const FxEngine = {
  /** The cue for an id, or null when nothing renders it. */
  resolve(id: string | null | undefined): FxCue | null {
    if (!id) return null;
    const base = CUES[id as FxCueId];
    if (!base) return null;
    return { id: id as FxCueId, ...base };
  },

  /** Every id the engine knows. The catalog invariant test grades against it. */
  cueIds(): FxCueId[] {
    return Object.keys(CUES) as FxCueId[];
  },

  /**
   * May this cue draw right now?
   *
   * `drop` is deliberately not `queue`. An effect that fires four minutes after
   * it was typed, with no memory of why, is worse than one that never fires —
   * and the only reason it would be late is that the player was busy losing a
   * gateway.
   */
  eligible(cue: FxCue | null, ctx: FxContext): FxVerdict {
    if (!cue) return 'text';
    if (LIVE_HACK_PHASES.has(ctx.hackPhase ?? '')) return 'drop';
    if (ctx.reducedMotion) return 'text';
    if (!ctx.screenEffects) return 'text';
    if (ctx.mobile && cue.desktopOnly) return 'text';
    return 'play';
  },

  /**
   * Which of two colliding cues survives. Single slot by design — two effects
   * over one screen is noise, and the second one is always the one the player
   * just asked for.
   */
  preempt(active: FxCue | null, incoming: FxCue): FxCue {
    if (!active) return incoming;
    if (active.uninterruptible) return active;
    return incoming;
  },

  /**
   * The wall-clock cap for a cue, including the keyboard-hold ceiling. The
   * layer schedules against this rather than against `durationMs` directly.
   */
  effectiveDurationMs(cue: FxCue): number {
    if (cue.holdsKeyboard) return Math.min(cue.durationMs, KEYBOARD_HOLD_CAP_MS);
    return cue.durationMs;
  },

  /** True when a player keypress or click should end this cue. */
  playerCanInterrupt(cue: FxCue): boolean {
    return !cue.holdsKeyboard;
  },
};
