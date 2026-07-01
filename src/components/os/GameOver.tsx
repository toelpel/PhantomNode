import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { ConfirmDialog } from './ConfirmDialog';

export function GameOver() {
  const seized = useNetworkStore((s) => s.trace.gatewaySeized);
  const tick = useGameStore((s) => s.clock.tick);
  const credits = useGameStore((s) => s.credits);
  const player = usePlayerStore();
  const hardReset = useGameStore((s) => s.hardReset);
  const [phase, setPhase] = useState<'glitch' | 'reveal' | 'stats' | 'idle'>(
    'idle',
  );
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!seized) {
      setPhase('idle');
      return;
    }
    SoundEngine.gatewaySeized();
    setPhase('glitch');
    const t1 = setTimeout(() => setPhase('reveal'), 800);
    const t2 = setTimeout(() => setPhase('stats'), 2400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [seized]);

  if (!seized) return null;

  const dayCount = Math.max(1, Math.floor(tick / (60 * 24)));

  return (
    <div
      className="fixed inset-0 z-[25000] bg-background/95 backdrop-blur-sm flex items-center justify-center font-mono"
      style={{
        animation: 'fade-in 0.8s ease forwards',
      }}
    >
      <div className="text-center">
        {phase !== 'idle' && (
          <div
            className={
              phase === 'glitch'
                ? 'text-danger text-4xl sm:text-7xl font-bold tracking-[0.3em] sm:tracking-[0.4em] glitch glow-text-red'
                : 'text-danger text-4xl sm:text-7xl font-bold tracking-[0.3em] sm:tracking-[0.4em] glow-text-red'
            }
          >
            GATEWAY SEIZED
          </div>
        )}
        {phase !== 'glitch' && phase !== 'idle' && (
          <div className="text-muted text-sm mt-6 tracking-widest max-w-[640px]">
            Physical hardware traced. All data confiscated.
            <br />
            Identity compromised.
          </div>
        )}
        {phase === 'stats' && (
          <>
            <div className="mt-10 mb-8 border border-border bg-surface p-6 text-left text-xs grid grid-cols-2 gap-x-12 gap-y-2 max-w-[480px] mx-auto">
              <Stat label="Days active" value={dayCount.toString()} />
              <Stat label="Hacks executed" value={player.totalHacks.toString()} />
              <Stat
                label="Missions completed"
                value={player.completedMissions.length.toString()}
              />
              <Stat label="Credits at seizure" value={`¢${credits.toLocaleString()}`} />
              <Stat label="Final rating" value={player.rating.toString()} />
              <Stat label="Faction" value={player.faction.toUpperCase()} />
            </div>
            <button
              type="button"
              onClick={() => {
                SoundEngine.uiClick();
                setConfirmReset(true);
              }}
              className="px-8 py-3 border border-primary text-primary tracking-[0.3em] uppercase hover:bg-primary hover:text-background transition-colors glow-green text-xs"
            >
              [ RETURN TO GATEWAY ]
            </button>
          </>
        )}
      </div>

      {/* hardReset wipes this run and lands on the gateway menu, where the
          player can start a new identity or load another slot. Gated so a
          stray click can't discard the seizure screen. */}
      <ConfirmDialog
        open={confirmReset}
        title="RETURN TO GATEWAY"
        body={
          <>
            This run is over — the gateway was seized. Returning powers down to
            the gateway menu, where you can re-roll a new identity or load
            another session.
          </>
        }
        confirmLabel="RETURN TO GATEWAY"
        cancelLabel="STAY"
        onConfirm={() => {
          setConfirmReset(false);
          hardReset();
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <>
      <div className="text-muted uppercase tracking-widest">{label}</div>
      <div className="text-primary text-right tabular-nums">{value}</div>
    </>
  );
}
