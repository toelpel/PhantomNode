import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { ConfirmDialog } from './ConfirmDialog';
import { Persistence } from '../../engine/Persistence';
import { ObituaryEngine } from '../../engine/ObituaryEngine';
import { useCheatStore } from '../../store/cheatStore';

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
  // One headstone per seizure, however often this effect re-runs.
  const writtenRef = useRef(false);
  // Who closed the run, if a named hunter's pursuit was the thing that landed.
  const closedByRef = useRef<string | undefined>(undefined);
  const causeRef = useRef('Gateway seized — trace completed');
  const tracers = useNetworkStore((s) => s.tracers);
  useEffect(() => {
    const caughtBy = tracers.find((t) => t.caught && t.handle)?.handle;
    if (caughtBy) {
      closedByRef.current = caughtBy;
      causeRef.current = `Traced home by ${caughtBy} on a bounty contract`;
    }
  }, [tracers]);

  useEffect(() => {
    if (!seized) return;
    SoundEngine.gatewaySeized();
    // Write the headstone exactly once. It goes to its own storage key, outside
    // the save slot, so `hardReset` below cannot take it with the run.
    if (!writtenRef.current) {
      writtenRef.current = true;
      const p = usePlayerStore.getState();
      Persistence.addObituary(
        ObituaryEngine.evaluate({
          handle: Persistence.listSlots().find(
            (s) => s.id === Persistence.getActiveSlotId(),
          )?.name ?? 'UNNAMED AGENT',
          diedAt: Date.now(),
          tick: useGameStore.getState().clock.tick,
          cause: causeRef.current,
          closedBy: closedByRef.current,
          credits: useGameStore.getState().credits,
          rating: p.rating,
          ethics: p.ethics,
          totalHacks: p.totalHacks,
          totalTraceEscapes: p.totalTraceEscapes,
          peopleBurned: p.peopleBurned,
          systemsDestroyed: p.systemsDestroyed,
          highSecBreaches: p.highSecBreaches,
          // 'clean' is the absence of a mark, not a mark — don't stamp it.
          mark:
            useCheatStore.getState().mark === 'clean'
              ? undefined
              : (useCheatStore.getState().mark as 'assisted' | 'compromised'),
        }),
      );
    }
    // Deliberate: this is the first beat of a timed reveal (glitch → reveal →
    // stats) that starts when the run ends. A time-driven sequence has no
    // render-time expression — `seized` says the run is over, not how far into
    // the animation we are. It runs once per seizure, not per render.
    // oxlint-disable-next-line react/set-state-in-effect
    setPhase('glitch');
    const t1 = setTimeout(() => setPhase('reveal'), 800);
    const t2 = setTimeout(() => setPhase('stats'), 2400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      // Rewind for the next seizure. This used to be a `setPhase('idle')` at the
      // top of the effect's not-seized branch; doing it in cleanup is the same
      // moment (the effect re-runs when `seized` flips) without a setState on
      // every run. Nothing reads `phase` while not seized — the component
      // returns null below — so this only matters for the next run's first
      // frame, which must not flash the previous run's stats block.
      setPhase('idle');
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
          <div className="text-muted text-sm mt-6 tracking-widest max-w-[640px] mx-auto">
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
              {/* Uplink's three obituary counters — what this life did to the
                  world, as opposed to how well it scored. Two runs with the same
                  rating should not read the same. */}
              <Stat label="People burned" value={player.peopleBurned.toString()} />
              <Stat
                label="Systems destroyed"
                value={player.systemsDestroyed.toString()}
              />
              <Stat
                label="Hard targets breached"
                value={player.highSecBreaches.toString()}
              />
              <Stat label="Trace escapes" value={player.totalTraceEscapes.toString()} />
            </div>
            <div className="text-muted text-[10px] tracking-widest mb-6 max-w-[480px] mx-auto">
              This identity has been added to the graveyard. It stays there after
              you start a new one.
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
