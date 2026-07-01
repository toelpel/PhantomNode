import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { useMobileStore } from '../../store/mobileStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';

function formatClock(tick: number): string {
  const totalSeconds = tick * 60;
  const hh = Math.floor(totalSeconds / 3600) % 24;
  const mm = Math.floor(totalSeconds / 60) % 60;
  return `${pad(hh)}:${pad(mm)}`;
}
const pad = (n: number) => n.toString().padStart(2, '0');

/**
 * The single persistent chrome bar at the top of the Mobile Shell. Replaces the
 * desktop's floating TraceHUD + Taskbar readouts: one live trace number, the
 * target IP + hop count during a session, and the standing heat / rep / credits
 * / clock. Glitches red past the danger threshold. Hosts the menu button — the
 * only way into pause/settings on touch.
 */
export function MobileStatusBar() {
  const session = useNetworkStore((s) => s.session);
  const trace = useNetworkStore((s) => s.trace);
  const route = useNetworkStore((s) =>
    s.session ? s.session.bounceRoute : s.selectedRoute,
  );
  const tick = useGameStore((s) => s.clock.tick);
  const paused = useGameStore((s) => s.clock.paused);
  const credits = useGameStore((s) => s.credits);
  const rating = usePlayerStore((s) => s.rating);
  const heat = usePlayerStore((s) => s.heat);
  const openSystemMenu = useMobileStore((s) => s.openSystemMenu);

  const connected = !!session?.connected;
  const active = connected ? session!.traceProgress : 0;
  const passive = trace.active ? trace.progress : 0;
  const displayTrace = connected ? active : passive;
  const danger = active >= 70 || passive >= 40;
  const target = session ? getServerById(session.targetServerId) : null;

  return (
    <header
      className="flex-none bg-[#080a0d] border-b border-border phosphor select-none"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      {/* Row 1 — brand + menu + live trace. */}
      <div className="flex items-center gap-2 px-3 h-9">
        <button
          type="button"
          aria-label="Menu"
          onClick={() => {
            SoundEngine.uiClick();
            openSystemMenu();
          }}
          className="tap w-9 h-9 -ml-1 flex items-center justify-center text-primary text-lg leading-none active:bg-primary-ghost"
        >
          ☰
        </button>
        <span className="text-primary font-bold text-[13px] tracking-[0.18em] leading-none">
          PHANTOM<span className="text-muted">//</span>NODE
        </span>

        <div className="flex-1" />

        <div className="flex items-baseline gap-1.5 leading-none">
          <span
            className={
              danger
                ? 'type-micro text-danger glow-text-red glitch tracking-[0.25em] font-bold'
                : 'type-micro text-primary tracking-[0.25em] font-bold'
            }
          >
            TRACE
          </span>
          <span
            className={
              danger
                ? 'font-display text-[17px] font-semibold text-danger glow-text-red tabular-nums'
                : 'font-display text-[17px] font-semibold text-accent tabular-nums'
            }
          >
            {Math.round(displayTrace).toString().padStart(2, '0')}%
          </span>
        </div>
      </div>

      {/* Row 2 — session target/hops (or heat readout) + standing stats. */}
      <div className="flex items-center gap-3 px-3 pb-1.5 type-micro text-muted tracking-wider">
        {connected && target ? (
          <>
            <span className="text-accent truncate">▸ {target.ip}</span>
            <span className="text-muted">H{route.length}/8</span>
          </>
        ) : (
          <span className="text-muted">
            {route.length > 1 ? `ROUTE H${route.length}/8` : 'IDLE'}
          </span>
        )}

        <div className="flex-1" />

        <span
          className={
            heat >= 67
              ? 'text-danger glow-text-red'
              : heat >= 34
                ? 'text-warn'
                : 'text-muted'
          }
        >
          HEAT {Math.round(heat).toString().padStart(2, '0')}
        </span>
        <span className="text-accent">R{rating}</span>
        <span className="text-accent">¢{credits.toLocaleString()}</span>
        <span
          className={
            paused
              ? 'font-display text-[12px] text-primary opacity-50 tabular-nums'
              : 'font-display text-[12px] text-primary glow-text-green tabular-nums'
          }
        >
          {formatClock(tick)}
        </span>
      </div>
    </header>
  );
}
