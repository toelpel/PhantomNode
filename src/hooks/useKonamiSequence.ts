import { useEffect, useRef } from 'react';
import { CheatEngine, KONAMI_HOOK_ID } from '../engine/CheatEngine';
import { cheatById } from '../data/cheats';
import { useCheatStore } from '../store/cheatStore';

/**
 * The one hook that deserves its native input.
 *
 * Every other code in the catalog is a word you type into the shell. This one
 * is a sequence, and entering it as `uuddlrlrba` would be reciting a joke
 * rather than telling it — so the desktop listens for the actual arrow keys.
 * The typed form still resolves through the normal shell path, which is how
 * the mobile shell (no arrow keys) reaches the same hook.
 *
 * Deliberately narrow so it cannot eat anything: it only ever *observes*, never
 * calls preventDefault, ignores events from text fields (where the terminal
 * uses the arrow keys for history), and its buffer only holds keys that appear
 * in the sequence at all.
 */
export function useKonamiSequence(enabled = true) {
  const buffer = useRef<string[]>([]);

  useEffect(() => {
    if (!enabled) return;

    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      // The terminal drives command history off the arrow keys, and every
      // other input is somebody typing. Same guard the app-level shortcuts use.
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      buffer.current = CheatEngine.pushSequenceKey(buffer.current, e.key);
      if (!CheatEngine.isKonami(buffer.current)) return;

      buffer.current = [];
      const hook = cheatById(KONAMI_HOOK_ID);
      if (hook) useCheatStore.getState().applyCheat(hook);
    };

    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
      // Drop a half-entered sequence when the listener goes away. Without this
      // the buffer survives a hack overlay or an identity reset, and four
      // presses from before the interruption would combine with six after it
      // into a match — the same ten keys, but not the same gesture.
      buffer.current = [];
    };
  }, [enabled]);
}
