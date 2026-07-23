import { useCallback } from 'react';
import { FxEngine } from '../engine/FxEngine';
import { useFxStore } from '../store/fxStore';
import { useNetworkStore } from '../store/networkStore';
import { useUIStore } from '../store/uiStore';
import { useIsMobile } from './useIsMobile';
import type { FxCueId } from '../types/fx';

/**
 * Hands a shell result's cue to the FX bus.
 *
 * The one place the shell's `fx` field becomes a decision, so the eligibility
 * frame is built once: hack phase, reduced motion, the screen-effects setting,
 * mobile. The engine rules, this hook obeys, and the caller learns whether the
 * visual played so it can decide what to print.
 */
export function useShellFx(): (id: FxCueId | undefined) => 'play' | 'text' | 'drop' {
  const mobile = useIsMobile();
  const fire = useFxStore((s) => s.fire);
  const reducedMotion = useUIStore((s) => s.reducedMotion);
  const screenEffects = useUIStore((s) => s.screenEffects);

  return useCallback(
    (id) => {
      if (!id) return 'text';
      const cue = FxEngine.resolve(id);
      const verdict = FxEngine.eligible(cue, {
        // Read at call time rather than subscribed: a stale phase here would
        // let a cue draw over a breach that started between renders.
        hackPhase: useNetworkStore.getState().session?.phase ?? null,
        reducedMotion,
        screenEffects,
        mobile,
      });
      if (verdict === 'play') fire(id);
      return verdict;
    },
    [fire, reducedMotion, screenEffects, mobile],
  );
}
