import type { ReactNode } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { TraceEngine } from '../../engine/TraceEngine';

interface HackOverlayProps {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Right-aligned slot for the AUTOPILOT control (top of the panel). */
  autopilot?: ReactNode;
}

/**
 * Cinematic full-screen container shared by every hack phase. Dimms the desktop,
 * pins a permanent trace bar to the bottom, and keeps each minigame focused.
 */
export function HackOverlay({
  title,
  subtitle,
  children,
  footer,
  autopilot,
}: HackOverlayProps) {
  const session = useNetworkStore((s) => s.session);
  const currentTick = useNetworkStore((s) => s.currentTick);
  const trace = session?.traceProgress ?? 0;
  const danger = trace >= 70;
  // Live rate the player is currently paying — climbs with dwell + phase heat.
  const elapsed = session ? currentTick - session.startedAtTick : 0;
  const rate =
    session && session.connected
      ? TraceEngine.effectiveSpeed(session.traceSpeed, elapsed, session.phase)
      : 0;
  const escalating = TraceEngine.dwellMultiplier(elapsed) > 1.05;

  return (
    <div className="fixed inset-0 z-[14000] flex items-center justify-center font-mono">
      <div className="absolute inset-0 bg-background/85 backdrop-blur-md" />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, transparent 35%, rgba(0,0,0,0.7) 90%)',
        }}
      />

      <div className="relative z-10 w-[760px] max-w-[92vw] border border-primary/40 bg-surface/95 p-6 glow-green">
        <div className="flex items-start justify-between gap-4 mb-1">
          <div className="flex-1 min-w-0">
            <div className="text-primary text-xs tracking-[0.4em]">{title}</div>
            {subtitle && (
              <div className="text-muted text-[11px] tracking-widest mt-1">
                {subtitle}
              </div>
            )}
          </div>
          {autopilot && <div className="shrink-0">{autopilot}</div>}
        </div>

        <div className="my-3">{children}</div>

        <div className="border-t border-border/80 pt-3 mt-4">
          <div className="flex items-center justify-between text-[10px] tracking-widest mb-1">
            <span className={danger ? 'text-danger' : 'text-muted'}>
              TRACE {Math.round(trace)}%
              {rate > 0 && (
                <span className={escalating ? 'text-danger ml-2' : 'text-muted ml-2'}>
                  ↑{rate.toFixed(1)}/t{escalating ? ' ⚠ ESCALATING' : ''}
                </span>
              )}
            </span>
            <span className="text-muted">
              SESSION {session?.id.slice(-6).toUpperCase()}
            </span>
          </div>
          <div className="h-1 bg-background border border-border">
            <div
              className={danger ? 'h-full bg-danger' : 'h-full bg-primary'}
              style={{
                width: `${Math.round(trace)}%`,
                transition: 'width 0.4s linear',
                boxShadow: danger ? '0 0 8px rgba(255,51,85,0.5)' : undefined,
              }}
            />
          </div>
          {footer}
        </div>
      </div>
    </div>
  );
}
