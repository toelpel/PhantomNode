/**
 * The single live screen effect.
 *
 * One slot, deliberately. Two effects over one screen is noise, and the second
 * is always the one the player just asked for — `FxEngine.preempt` arbitrates,
 * this store just holds the answer.
 *
 * Not persisted, and it must not be: a cue is a moment, and a moment restored
 * from disk four days later is a haunting.
 */

import { create } from 'zustand';
import { FxEngine } from '../engine/FxEngine';
import type { FxCue, FxCueId } from '../types/fx';

interface FxState {
  cue: FxCue | null;
  /**
   * Bumped on every fire, including a re-fire of the cue already running.
   * Cue components key off it, so typing `degauss` twice replays the effect
   * instead of doing nothing because the state object compared equal.
   */
  nonce: number;
  /** Wall-clock ms at which the live cue started. */
  startedAt: number;

  /** Play a cue. Returns false when the active one refused to yield. */
  fire: (id: FxCueId) => boolean;
  /** Player pressed a key or clicked. Ends the cue unless it holds the keyboard. */
  interrupt: () => void;
  /** A hack started, a trace fired, the run needs the screen back. Always ends it. */
  cancel: () => void;
  /** The cue reached its own end. */
  finish: (nonce: number) => void;
  /** True while a cue is refusing to let the player type. */
  keyboardHeld: () => boolean;
}

export const useFxStore = create<FxState>((set, get) => ({
  cue: null,
  nonce: 0,
  startedAt: 0,

  fire: (id) => {
    const incoming = FxEngine.resolve(id);
    if (!incoming) return false;
    const active = get().cue;
    const winner = FxEngine.preempt(active, incoming);
    if (active && winner === active) return false;
    set((s) => ({ cue: winner, nonce: s.nonce + 1, startedAt: Date.now() }));
    return true;
  },

  interrupt: () => {
    const cue = get().cue;
    if (!cue) return;
    if (!FxEngine.playerCanInterrupt(cue)) return;
    set({ cue: null });
  },

  // System cancellation ignores every flag. The one cue that refuses player
  // interrupts still yields here — the exception protects the joke, not the
  // player's ability to react to a breach.
  cancel: () => set({ cue: null }),

  finish: (nonce) => {
    // Guarded on the nonce so a stale timer from a preempted cue cannot clear
    // the one that replaced it.
    if (get().nonce !== nonce) return;
    set({ cue: null });
  },

  keyboardHeld: () => !!get().cue?.holdsKeyboard,
}));
