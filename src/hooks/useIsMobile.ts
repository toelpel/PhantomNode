import { useEffect, useState } from 'react';

/**
 * Layout selection for the Mobile Shell (PRD #21).
 *
 * The whole desktop-vs-mobile decision funnels through one pure function so it
 * can be unit-tested in the node env (the hook wrapper below just feeds it live
 * browser state). Two signals:
 *   - a COARSE pointer (touch, no mouse) → mobile, regardless of width. This is
 *     the primary signal and catches phones AND tablets.
 *   - a fine pointer but a narrow viewport → mobile too. This is the fallback
 *     that catches browser device-emulation and thin desktop windows.
 */
export interface PointerEnv {
  /** matchMedia('(pointer: coarse)').matches — touch-primary device. */
  coarsePointer: boolean;
  /** window.innerWidth in CSS px. */
  width: number;
}

/** At or below this viewport width we treat a session as mobile even on a
 *  fine pointer (emulators, thin windows). Tablet portrait (~768) and phones. */
export const MOBILE_MAX_WIDTH = 768;

export function resolveIsMobile(env: PointerEnv): boolean {
  if (env.coarsePointer) return true;
  return env.width <= MOBILE_MAX_WIDTH;
}

function readEnv(): PointerEnv {
  const coarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  return { coarsePointer, width: window.innerWidth };
}

/**
 * Reactive layout gate. Re-resolves on pointer-type change, resize, and
 * orientation change so rotating the device or resizing the browser flips the
 * shell live. Consumed once, at the app root.
 */
export function useIsMobile(): boolean {
  const [mobile, setMobile] = useState<boolean>(() => resolveIsMobile(readEnv()));

  useEffect(() => {
    const update = () => setMobile(resolveIsMobile(readEnv()));
    const mq = window.matchMedia('(pointer: coarse)');
    // Safari <14 only supports the deprecated addListener API.
    mq.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    update();
    return () => {
      mq.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return mobile;
}
