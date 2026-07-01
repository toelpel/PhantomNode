import { useCallback, useRef } from 'react';
import { ShellEngine, type ShellContext } from '../engine/ShellEngine';
import { SoundEngine } from '../engine/SoundEngine';

interface Session {
  head: string;
  matches: string[];
  index: number;
}

/**
 * Shell-style Tab / Shift+Tab menu completion for a text input.
 *
 * - Tab           → complete uniquely, or start cycling forward through matches.
 * - Shift+Tab     → cycle backward (or jump to the last match).
 * - Typing        → call `reset()` from onChange to end the current menu.
 *
 * Programmatic `setInput` (what this hook does) does NOT fire the input's
 * onChange, so an active menu survives across Tab presses until the user types.
 */
export function useShellCompletion(
  input: string,
  setInput: (s: string) => void,
  ctx: ShellContext,
  onMenu?: (typed: string, matches: string[]) => void,
) {
  const session = useRef<Session | null>(null);

  const reset = useCallback(() => {
    session.current = null;
  }, []);

  const cycle = useCallback(
    (reverse: boolean) => {
      SoundEngine.keyThock?.();

      // Already in a menu → step to the next/previous candidate.
      if (session.current) {
        const s = session.current;
        const len = s.matches.length;
        s.index = (s.index + (reverse ? -1 : 1) + len) % len;
        setInput(s.head + s.matches[s.index]);
        return;
      }

      // Fresh completion.
      const { head, matches } = ShellEngine.candidates(input, ctx);
      if (matches.length === 0) return;
      if (matches.length === 1) {
        setInput(head + matches[0] + ' ');
        return;
      }
      const index = reverse ? matches.length - 1 : 0;
      session.current = { head, matches, index };
      setInput(head + matches[index]);
      onMenu?.(input, matches);
    },
    // ctx is a fresh literal each render; that's fine — cycle just re-binds.
    [input, ctx, setInput, onMenu],
  );

  return { cycle, reset };
}
