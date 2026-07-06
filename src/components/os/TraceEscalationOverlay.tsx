import { useCallback, useEffect } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { TraceEngine } from '../../engine/TraceEngine';
import { SoundEngine } from '../../engine/SoundEngine';

/**
 * Full-screen passive-trace escalation shown after a forced disconnect
 * (trace.active). This is the player's LAST counterplay: the trace is closing
 * in, but the bounce session still exists, so you can retreat through it and
 * scrub each hop — every hop you back-hack slows the climb, and clearing the
 * whole route shakes the trace off (gateway safe). Click a hop or hammer
 * [SPACE]/[ENTER]; it's a reaction race against the bar.
 *
 * Shared by Desktop and the Mobile Shell so both carry the identical pressure.
 * The red vignette stays pointer-transparent; only the console takes input.
 */
export function TraceEscalationOverlay() {
  const progress = useNetworkStore((s) => s.trace.progress);
  const session = useNetworkStore((s) => s.session);
  const servers = useNetworkStore((s) => s.servers);
  const backHackHop = useNetworkStore((s) => s.backHackHop);

  const route = session?.bounceRoute ?? [];
  const logsCleaned = session?.logsCleaned ?? [];

  // Cheap (≤8 hops) — recompute inline rather than memo a fresh-array dep.
  const order = TraceEngine.backHackOrder(route);
  const nextNode = TraceEngine.nextBackHackNode(route, logsCleaned);
  const dirtyCount = TraceEngine.uncleanedHops(route, logsCleaned).length;
  // Telegraph the cost of doing nothing: what the next tick will add.
  const climbPerTick = TraceEngine.escalationStep(dirtyCount);

  const nameFor = useCallback(
    (id: string) => servers.find((s) => s.id === id)?.name ?? id,
    [servers],
  );

  const back = useCallback(() => {
    if (!nextNode) return;
    SoundEngine.uiClick();
    backHackHop();
  }, [nextNode, backHackHop]);

  // Keyboard: Space/Enter back-hacks the current hop — fastest under pressure.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      back();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [back]);

  return (
    <div className="fixed inset-0 z-[15000] pointer-events-none">
      {/* Danger vignette — intensifies with progress. Never eats clicks. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, transparent 30%, rgba(255,51,85,0.18) 90%)',
          opacity: 0.6 + progress / 250,
          transition: 'opacity 0.4s',
        }}
      />

      {/* Back-hack console — the only interactive layer. */}
      <div className="absolute top-10 left-1/2 -translate-x-1/2 w-[min(92vw,540px)] pointer-events-auto">
        <div className="border border-danger bg-background/95 p-4 font-mono text-danger glow-text-red">
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-xs tracking-[0.35em] glitch">
              ⚠ TRACE ESCALATION
            </span>
            <span className="text-lg tabular-nums">{Math.round(progress)}%</span>
          </div>

          <div className="h-1.5 w-full bg-danger/20 mb-3">
            <div
              className="h-full bg-danger transition-[width] duration-300"
              style={{ width: `${Math.round(progress)}%` }}
            />
          </div>

          <p className="text-[10px] leading-relaxed text-danger/80 mb-3">
            Forced disconnect — the trace is closing on your gateway. Scrub every
            hop to shake it. Each hop you back-hack slows the climb; clear them
            all and you slip away.{' '}
            <span className="text-primary">
              Now climbing +{climbPerTick}%/tick.
            </span>
          </p>

          {/* Retreat chain: target-side first, walking home. */}
          <div className="flex flex-wrap gap-1.5 mb-3">
            {order.map((id) => {
              const cleaned = logsCleaned.includes(id);
              const isNext = id === nextNode;
              return (
                <span
                  key={id}
                  className={[
                    'px-2 py-0.5 text-[10px] tracking-wider border',
                    cleaned
                      ? 'border-primary text-primary'
                      : isNext
                        ? 'border-danger text-danger animate-pulse'
                        : 'border-danger/30 text-danger/50',
                  ].join(' ')}
                >
                  {cleaned ? '✓ ' : isNext ? '▸ ' : ''}
                  {nameFor(id)}
                </span>
              );
            })}
          </div>

          {nextNode ? (
            <button
              type="button"
              onClick={back}
              className="w-full border border-danger py-2 text-xs tracking-[0.3em] text-danger hover:bg-danger hover:text-background transition-colors"
            >
              ⌫ BACK-HACK {nameFor(nextNode)} · [SPACE]
            </button>
          ) : (
            <div className="w-full border border-primary py-2 text-center text-xs tracking-[0.3em] text-primary">
              ⚡ TRACE SHAKEN
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
