import { hapticsEnabled } from '../store/settings';

/**
 * Haptics — vibration feedback on key beats (PRD #21, slice 6). Pure engine:
 * capability-checks `navigator.vibrate`, respects the shared haptics setting,
 * and no-ops everywhere it can't fire (desktop, unsupported browsers, setting
 * off). Called alongside the SoundEngine cues so touch play feels tactile.
 */
export const Haptics = {
  supported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    );
  },

  buzz(pattern: number | number[]): void {
    if (!hapticsEnabled()) return;
    if (!Haptics.supported()) return;
    try {
      navigator.vibrate(pattern);
    } catch {
      /* some browsers throw if called without a user gesture — ignore */
    }
  },

  /** A short tick — key locks, char confirms. */
  tick(): void {
    Haptics.buzz(8);
  },

  /** A double pulse — success (hack complete, wire done). */
  success(): void {
    Haptics.buzz([12, 40, 18]);
  },

  /** An urgent stutter — trace warning threshold crossed. */
  warning(): void {
    Haptics.buzz([0, 40, 50, 40]);
  },

  /** A heavy triple — gateway seized / catastrophe. */
  heavy(): void {
    Haptics.buzz([30, 60, 30, 60, 30]);
  },
};
