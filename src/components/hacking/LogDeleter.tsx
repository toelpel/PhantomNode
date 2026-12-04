import { missingToolLabel } from './missingTool';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { reducedMotion } from '../../store/settings';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { MasteryEngine } from '../../engine/MasteryEngine';
import { HackOverlay } from './HackOverlay';
import { AutopilotButton } from './AutopilotButton';

const TICK_MS = 100;

export function LogDeleter() {
  const session = useNetworkStore((s) => s.session);
  const cleanLog = useNetworkStore((s) => s.cleanLog);
  const disconnect = useNetworkStore((s) => s.disconnect);
  const logSoftware = usePlayerStore((s) => s.usableSoftware('log_deleter')[0]);
  const aiDisrupter = usePlayerStore(
    (s) => s.usableSoftware('ai_disrupter')[0],
  );

  // Lock the bounce route at session start so we have a stable array reference
  // for the rest of the phase. Without this useMemo, the array re-allocated on
  // every render and the cleaning loop infinitely re-scheduled itself.
  const sessionId = session?.id;
  const hops = useMemo(
    () =>
      session?.bounceRoute.filter((id) => id !== 'gateway') ?? [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessionId],
  );
  const speed = (logSoftware?.version ?? 1) * 4;

  const [progress, setProgress] = useState<Record<string, number>>(() =>
    Object.fromEntries(hops.map((id) => [id, 0])),
  );
  const [priority, setPriority] = useState<string | null>(hops[0] ?? null);
  const [autopilot, setAutopilot] = useState(false);

  const target = session ? getServerById(session.targetServerId) : null;
  const mastery = usePlayerStore((s) => s.mastery.log_deleter);
  const logSoftwareVersion = logSoftware?.version;
  const eligibility = useMemo(
    () =>
      MasteryEngine.canAutopilot({
        category: 'log_deleter',
        mastery,
        targetSecurity: target?.securityLevel ?? 1,
        softwareVersion: logSoftwareVersion,
      }),
    [mastery, target?.securityLevel, logSoftwareVersion],
  );

  const engageAutopilot = useCallback(() => {
    setAutopilot(true);
    const next: Record<string, number> = {};
    hops.forEach((id) => {
      next[id] = 100;
      cleanLog(id);
    });
    setProgress(next);
  }, [hops, cleanLog]);

  // Read latest progress/priority from inside the interval without re-binding.
  const progressRef = useRef(progress);
  const priorityRef = useRef(priority);
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);
  useEffect(() => {
    priorityRef.current = priority;
  }, [priority]);

  const allClean = hops.every((id) => (progress[id] ?? 0) >= 100);

  // Single stable interval driven by refs.
  useEffect(() => {
    if (allClean || hops.length === 0) return;
    const id = window.setInterval(() => {
      const prev = progressRef.current;
      const next = { ...prev };
      const prio = priorityRef.current;
      const target =
        prio && (next[prio] ?? 0) < 100
          ? prio
          : hops.find((h) => (next[h] ?? 0) < 100);
      if (!target) return;
      const bonus = target === prio ? 1.3 : 1.0;
      const v = Math.min(100, (next[target] ?? 0) + speed * bonus);
      next[target] = v;
      setProgress(next);
      if (v === 100) {
        cleanLog(target);
        SoundEngine.uiClick();
      }
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [allClean, hops, speed, cleanLog]);

  // 'D' key — mark in-progress hop as priority
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.code !== 'KeyD') return;
      e.preventDefault();
      const prev = progressRef.current;
      const inProgress = hops.find(
        (h) => (prev[h] ?? 0) > 0 && (prev[h] ?? 0) < 100,
      );
      if (inProgress) {
        setPriority(inProgress);
        SoundEngine.keystroke();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [hops]);

  useEffect(() => {
    if (allClean) {
      // If the player has AI-Disrupter installed, soften the target as
      // they disconnect — counter-loop to the world-hardens system.
      if (aiDisrupter && session?.targetServerId) {
        useNetworkStore.getState().softenServer(session.targetServerId);
      }
      if (!autopilot && target && hops.length > 0) {
        // Log-scrub mastery — log-deleter has no skill ceiling per se, so
        // every completed pass counts as perfect.
        usePlayerStore
          .getState()
          .gainMastery('log_deleter', target.securityLevel, true);
      }
      const t = setTimeout(() => disconnect(true), 600);
      return () => clearTimeout(t);
    }
  }, [
    allClean,
    autopilot,
    disconnect,
    aiDisrupter,
    session?.targetServerId,
    target,
    hops.length,
  ]);

  const reduceMotion = reducedMotion();

  if (!session) return null;
  const dirtyCount = hops.filter((id) => (progress[id] ?? 0) < 100).length;

  return (
    <HackOverlay
      title="TRACE ELIMINATION PROTOCOL"
      subtitle={
        <>
          scrubbing logs across <span className="text-primary">{hops.length}</span>{' '}
          hops · tool:{' '}
          <span className="text-accent">
            {logSoftware?.name ?? missingToolLabel('log_deleter', 'LogScrubber')}
          </span>
          {aiDisrupter && (
            <>
              {' · '}
              <span className="text-[#aa88ff]">
                {aiDisrupter.name} — softening target on disconnect
              </span>
            </>
          )}
        </>
      }
      autopilot={
        !allClean && hops.length > 0 ? (
          <AutopilotButton eligibility={eligibility} onEngage={engageAutopilot} />
        ) : null
      }
      footer={
        <div className="mt-2 text-[10px] tracking-widest text-muted">
          tap a hop or press [D] to prioritise · {dirtyCount} hops remaining
        </div>
      }
    >
      <div className="space-y-1.5 my-2">
        {hops.map((id, idx) => {
          const server = getServerById(id);
          const pct = progress[id] ?? 0;
          const done = pct >= 100;
          const isPriority = id === priority;
          const isWorkingOnIt =
            !done &&
            (isPriority ||
              hops.find((h) => (progress[h] ?? 0) > 0 && (progress[h] ?? 0) < 100) === id);
          // Dissolve the row as the log is wiped: it visibly flashes primary,
          // smears left then flies off, blurring out — never a hard cut.
          // Staggered per line so a batch scrub (autopilot) cascades.
          const dissolve =
            done && !reduceMotion
              ? {
                  opacity: [1, 1, 0],
                  x: [0, -4, 400],
                  filter: ['blur(0px)', 'blur(0.5px)', 'blur(3px)'],
                  backgroundColor: [
                    'rgb(var(--color-primary) / 0.18)',
                    'rgb(var(--color-primary) / 0.10)',
                    'rgba(10,12,15,0)',
                  ],
                  transition: {
                    duration: 0.35,
                    ease: 'easeIn' as const,
                    delay: idx * 0.05,
                  },
                }
              : undefined;
          return (
            <motion.div
              key={id}
              animate={dissolve}
              onClick={() => {
                if (done) return;
                setPriority(id);
                SoundEngine.keystroke();
              }}
              className={[
                'flex items-center justify-between gap-3 p-2 border bg-background',
                done
                  ? 'border-primary/40'
                  : 'tap cursor-pointer active:bg-surface ' +
                    (isWorkingOnIt ? 'border-accent glow-cyan' : 'border-border'),
              ].join(' ')}
            >
              <div className="w-6 text-[11px] tracking-widest">
                {done ? (
                  <span className="text-primary">[D]</span>
                ) : isWorkingOnIt ? (
                  <span className="text-accent">[→]</span>
                ) : (
                  <span className="text-muted">[ ]</span>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-primary truncate text-[11px]">
                  {server?.name}
                </div>
                <div className="text-muted text-[10px]">{server?.ip}</div>
              </div>
              <div className="w-44">
                <div className="h-2 bg-background border border-border overflow-hidden">
                  <div
                    className={
                      done
                        ? 'h-full bg-primary'
                        : isWorkingOnIt
                          ? 'h-full bg-accent'
                          : 'h-full bg-border'
                    }
                    style={{
                      width: `${pct}%`,
                      transition: 'width 0.15s linear',
                    }}
                  />
                </div>
              </div>
              <div className="w-24 text-right text-[10px] tracking-widest">
                {done ? (
                  <span className="text-primary">CLEANED ✓</span>
                ) : isWorkingOnIt ? (
                  <span className="text-accent">{Math.round(pct)}%</span>
                ) : (
                  <span className="text-muted">PENDING</span>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      <div className="text-[10px] text-danger mt-3 tracking-widest">
        ⚠ disconnecting now leaves uncleaned logs on the target — reconnect to
        scrub them before an admin notices.
      </div>

      {!allClean && (
        <button
          type="button"
          onClick={() => {
            SoundEngine.uiClick();
            disconnect(true);
          }}
          className="tap mt-3 w-full h-11 border border-danger/70 text-danger text-[10px] tracking-[0.2em] hover:bg-danger hover:text-background active:bg-danger active:text-background"
        >
          ⏻ DISCONNECT NOW — LEAVE UNCLEANED LOGS
        </button>
      )}
    </HackOverlay>
  );
}
