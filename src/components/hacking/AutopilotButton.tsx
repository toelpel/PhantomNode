import { useCallback, useEffect, useState } from 'react';
import type { AutoEligibility } from '../../engine/MasteryEngine';
import { useNetworkStore } from '../../store/networkStore';
import { SoundEngine } from '../../engine/SoundEngine';

interface AutopilotButtonProps {
  eligibility: AutoEligibility;
  /**
   * Called once after a brief "engaging" beat. The minigame uses this to
   * fast-forward to its natural completion path (advance phase, mark hops
   * clean, simulate the correct action, etc).
   */
  onEngage: () => void;
}

const ENGAGE_DELAY_MS = 1100;

/**
 * Shared AUTOPILOT control. Renders in the top-right of every minigame's
 * HackOverlay. Three visual states: LOCKED (greyed + hint), READY (pulses,
 * clickable), ENGAGED (frozen frame while the auto-resolve plays).
 */
export function AutopilotButton({ eligibility, onEngage }: AutopilotButtonProps) {
  const [engaged, setEngaged] = useState(false);

  const handleClick = useCallback(() => {
    if (!eligibility.mode || engaged) return;
    setEngaged(true);
    SoundEngine.autopilotEngage();
    if (eligibility.tracePenalty > 0) {
      useNetworkStore.getState().bumpTrace(eligibility.tracePenalty);
    }
  }, [eligibility.mode, eligibility.tracePenalty, engaged]);

  useEffect(() => {
    if (!engaged) return;
    const t = window.setTimeout(onEngage, ENGAGE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [engaged, onEngage]);

  // Hotkey: A for autopilot (only fires if eligible & not yet engaged).
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.code !== 'KeyA') return;
      if (!eligibility.mode || engaged) return;
      e.preventDefault();
      handleClick();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [eligibility.mode, engaged, handleClick]);

  if (engaged) {
    return (
      <div className="flex flex-col items-end gap-0.5 text-right">
        <div className="text-[10px] tracking-[0.4em] text-accent animate-pulse">
          {eligibility.mode === 'outclass' ? 'OUTCLASS ENGAGED' : 'AUTOPILOT ENGAGED'}
        </div>
        <div className="text-[9px] text-muted italic">routine bypass · stand by</div>
      </div>
    );
  }

  const locked = eligibility.mode === null;
  const outclass = eligibility.mode === 'outclass';

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={locked}
      title={
        locked
          ? eligibility.unlockHint ?? eligibility.reason
          : `Press [A] · ${eligibility.reason}`
      }
      className={[
        // Width-capped: the unlock hint is a sentence, and uncapped it set the
        // width of the whole header row (see HackOverlay).
        'tap flex flex-col items-end justify-center gap-0.5 px-3 py-1.5 min-h-[40px] sm:max-w-[220px] border text-right transition-colors',
        locked
          ? 'border-border text-muted opacity-50 cursor-not-allowed'
          : outclass
            ? 'border-vance text-vance hover:bg-vance hover:text-background active:bg-vance active:text-background animate-pulse'
            : 'border-accent text-accent hover:bg-accent hover:text-background active:bg-accent active:text-background',
      ].join(' ')}
      style={
        outclass && !locked
          ? { boxShadow: '0 0 12px rgb(var(--color-vance) / 0.5)' }
          : !locked
            ? { boxShadow: '0 0 8px rgb(var(--color-accent) / 0.4)' }
            : undefined
      }
    >
      <div className="text-[10px] tracking-[0.4em]">
        [{locked ? 'A · LOCKED' : `A · ${eligibility.label}`}]
      </div>
      <div className="text-[9px] leading-[12px] tracking-wide opacity-80 normal-case">
        {locked ? eligibility.unlockHint ?? eligibility.reason : eligibility.reason}
      </div>
    </button>
  );
}
