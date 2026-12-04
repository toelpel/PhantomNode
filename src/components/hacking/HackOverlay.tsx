import type { ReactNode } from 'react';
import { useCallback, useEffect } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { TraceEngine } from '../../engine/TraceEngine';
import { TraceReadout } from '../../engine/TraceReadout';
import {
  ARM_THRESHOLD,
  SentinelEngine,
  type SentinelState,
} from '../../engine/SentinelEngine';
import { TraceFrame } from '../os/TraceFrame';
import { traceColor } from '../os/traceColor';
import { getServerById } from '../../data/servers';

/** Short telegraph label per armed countermeasure, shown in the SENTINEL row. */
const ARMED_LABEL: Record<NonNullable<SentinelState['armed']>, string> = {
  trace_surge: 'TRACE SURGE',
  re_cipher: 'RE-CIPHER',
  lock_harden: 'LOCK HARDEN',
  tool_jam: 'TOOL JAM',
};

/**
 * The Adaptive Sentinel readout — a confidence bar that reads the player, shown
 * only on sentinel targets, across every hack phase. When a countermeasure is
 * armed it flashes the telegraph so the punishment is never a surprise.
 */
function SentinelReadout({ sentinel }: { sentinel: SentinelState }) {
  const currentTick = useNetworkStore((s) => s.currentTick);
  const deploy = useNetworkStore((s) => s.deploySentinelDisrupt);
  const disrupter = usePlayerStore((s) => s.usableSoftware('ai_disrupter')[0]);

  const pct = Math.min(100, Math.round((sentinel.confidence / ARM_THRESHOLD) * 100));
  const hot = pct >= 70;
  const armed = sentinel.armed;
  const canDisrupt = SentinelEngine.canDisrupt(sentinel, currentTick);

  return (
    <div className="flex items-center gap-2 text-[10px] tracking-widest mb-1">
      <span className={armed ? 'text-danger' : hot ? 'text-warn' : 'text-accent'}>
        SENTINEL {pct}%
      </span>
      <div className="flex-1 h-1 bg-background border border-border overflow-hidden">
        <div
          className="h-full"
          style={{
            width: `${pct}%`,
            background: armed ? 'rgb(var(--color-danger))' : hot ? 'rgb(var(--color-warn))' : 'rgb(var(--color-accent))',
            transition: 'width 0.4s linear, background-color 0.3s linear',
          }}
        />
      </div>
      {armed ? (
        <span className="text-danger glitch">⚠ {ARMED_LABEL[armed]} INCOMING</span>
      ) : sentinel.blindSpot && !sentinel.firstArmSuppressed ? (
        <span className="text-primary">◐ BLIND SPOT — maintainer phished</span>
      ) : (
        <span className="text-muted">reading you</span>
      )}
      {disrupter && (
        <button
          type="button"
          disabled={!canDisrupt}
          onClick={() => deploy(disrupter.version)}
          title="Deploy AI-Disrupter: drop the sentinel's read and clear any pending countermeasure."
          className={[
            'tap px-2 py-0.5 border text-[9px] tracking-widest',
            canDisrupt
              ? 'border-accent text-accent hover:bg-accent hover:text-background'
              : 'border-border text-muted',
          ].join(' ')}
        >
          {canDisrupt ? '⚡ DISRUPT' : 'RECHARGING'}
        </button>
      )}
    </div>
  );
}

interface HackOverlayProps {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Right-aligned slot for the AUTOPILOT control (top of the panel). */
  autopilot?: ReactNode;
}

/** One security layer's live state in the Connection Analyser. */
function AnalyserLayer({
  label,
  present,
  open,
  active,
}: {
  label: string;
  present: boolean;
  open: boolean;
  active: boolean;
}) {
  if (!present) return <span className="text-muted/60">{label} —</span>;
  return (
    <span className={open ? 'text-primary' : active ? 'text-warn' : 'text-danger'}>
      {label} {open ? '○ bypassed' : active ? '◐ breaching' : '● secure'}
    </span>
  );
}

/**
 * The Connection Analyser (Uplink) — a live readout of your route pipeline and
 * the target's security layers flipping secure → bypassed as you break in. Shown
 * only during the front-door phases; by `access` you're root and it's moot.
 */
function ConnectionAnalyser() {
  const session = useNetworkStore((s) => s.session);
  if (!session) return null;
  const phase = session.phase;
  if (phase !== 'connecting' && phase !== 'proxies' && phase !== 'password') return null;
  const target = getServerById(session.targetServerId);
  if (!target) return null;
  const rank = { connecting: 0, proxies: 1, password: 2 }[phase];
  const proxyOpen = session.skipBypass || target.proxies === 0 || rank > 1;
  const authOpen = session.skipBypass || target.passwordStrength === 0;
  const hops = session.bounceRoute.length - 1;
  return (
    <div className="flex items-center gap-3 text-[10px] tracking-widest mb-1 flex-wrap">
      <span className="text-accent">◈ ANALYSER</span>
      <span className="text-muted">
        pipeline: gw → {hops} hop{hops === 1 ? '' : 's'} → {target.name}
      </span>
      <AnalyserLayer label="PROXY" present={target.proxies > 0} open={proxyOpen} active={phase === 'proxies'} />
      <AnalyserLayer label="AUTH" present={target.passwordStrength > 0} open={authOpen} active={phase === 'password'} />
      {session.sentinel && <span className="text-accent">SENTINEL ● watching</span>}
    </div>
  );
}

/**
 * Cinematic full-screen container shared by every hack phase. Dims the desktop
 * and makes the TRACE the star: the screen-edge frame burns clockwise as a
 * fuse, a giant numeral reads the % top-center, and a 4px bar backs it up.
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
  const abandonHack = useNetworkStore((s) => s.abandonHack);

  // Bail is available in every phase and never fatal — Esc or the button below.
  const bail = useCallback(() => {
    SoundEngine.uiClick();
    abandonHack();
  }, [abandonHack]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      bail();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [bail]);

  const trace = session?.traceProgress ?? 0;
  const fraction = trace / 100;
  // Live rate the player is currently paying — climbs with dwell + phase heat.
  const elapsed = session ? currentTick - session.startedAtTick : 0;
  const rate =
    session && session.connected
      ? TraceEngine.effectiveSpeed(session.traceSpeed, elapsed, session.phase)
      : 0;
  const escalating = TraceEngine.dwellMultiplier(elapsed) > 1.05;

  // What the Trace-Tracker in the gateway lets you actually read. Without one
  // you get a coarse band and the burning frame — enough to bail on, never
  // enough to cut it fine. The 75% bail warning still fires either way, so an
  // unaided agent is warned even though they can't see the tripwire.
  const fidelity = usePlayerStore((s) => s.traceFidelity());
  const band = TraceReadout.band(trace);
  const readable = TraceReadout.showsPercent(fidelity);
  const danger = readable ? trace >= 75 : band.danger;
  // Colour follows the READING, not the truth — at fidelity 0 an exact ramp
  // would hand back the precision the digits are withholding.
  const shownFraction = TraceReadout.displayFraction(trace, fidelity);
  const color = traceColor(readable ? fraction : shownFraction);
  const eta = TraceReadout.showsEta(fidelity)
    ? TraceReadout.eta(trace, rate)
    : null;
  // Fidelity 2 — which bounce node the investigators have worked back to.
  const tracedNode =
    TraceReadout.showsHop(fidelity) && session && session.bounceRoute.length > 1
      ? TraceEngine.getCurrentTraceNode(
          session.bounceRoute,
          session.logsCleaned,
          trace,
        )
      : null;
  const tracedName = tracedNode
    ? (getServerById(tracedNode)?.name ?? tracedNode)
    : null;

  return (
    <div className="fixed inset-0 z-[14000] font-mono">
      <div className="absolute inset-0 bg-background/85 backdrop-blur-md" />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, transparent 35%, rgba(0,0,0,0.7) 90%)',
        }}
      />

      {/* The trace IS the frame — a burning fuse clockwise from top-left. */}
      <TraceFrame fraction={fraction} mode="hack" />

      {/* Giant trace numeral, top-center. Colour ramps with the fuse. */}
      <div className="absolute top-8 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none">
        <div className="type-micro tracking-[0.4em] text-muted mb-1">TRACE</div>
        <div
          className={[
            // A band WORD can't wear the numeral's size without wrapping, so
            // the unaided reading gets its own scale. Same slot, same colour
            // ramp, visibly a cruder instrument.
            readable ? 'type-display-xl tabular-nums' : 'type-display-l',
            danger ? 'glitch' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          style={{
            color,
            textShadow: danger
              ? '0 0 14px rgb(var(--color-danger) / 0.7)'
              : `0 0 10px ${color}`,
            transition: 'color 0.4s linear',
          }}
          title={
            readable
              ? undefined
              : 'No Trace-Tracker installed — coarse reading only. Buy one in the Darknet Market.'
          }
        >
          {TraceReadout.label(trace, fidelity)}
        </div>
        {/* 4px backup linear bar beneath the numeral. Quantised to the band
            without an instrument — a coarse dial gets a coarse needle. */}
        <div className="mt-2 h-1 w-40 bg-background border border-border overflow-hidden">
          <div
            className="h-full"
            style={{
              width: `${Math.round(shownFraction * 100)}%`,
              background: color,
              transition: 'width 0.4s linear, background-color 0.4s linear',
            }}
          />
        </div>
      </div>

      {/* Scrollable panel layer — the decorative numeral/frame above stay
          fixed while a tall panel (file list + shell + side channels) can
          scroll instead of clipping past the taskbar. */}
      <div className="absolute inset-0 z-10 overflow-y-auto flex items-start justify-center pt-24 pb-10 px-2 sm:pt-28 sm:px-4">
      <div className="relative w-[760px] max-w-[96vw] sm:max-w-[92vw] border border-primary/40 bg-surface/95 p-3 sm:p-6 glow-green">
        {/* Header stacks on a phone so the title/subtitle get full width and the
            controls don't overlap or force one-word-per-line wrapping. */}
        {/* Title + controls share the first row; the subtitle gets a full-width
            row of its own BELOW it. With both in one column beside the controls,
            a locked autopilot's unlock hint claimed ~500px and squeezed the
            title and subtitle into a 130px gutter — one word per line, in every
            phase of every hack. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4 mb-1">
          <div className="flex-1 min-w-0 text-primary text-sm sm:text-xs tracking-[0.2em] sm:tracking-[0.3em] sm:whitespace-nowrap">
            {title}
          </div>
          <div className="shrink-0 flex items-stretch gap-2 w-full sm:w-auto justify-end">
            {autopilot}
            <button
              type="button"
              onClick={bail}
              title="Cut the connection and return to the desktop. Never a game-over."
              className="tap px-3 py-2 min-h-[40px] border border-danger/70 text-danger hover:bg-danger hover:text-background active:bg-danger active:text-background text-[10px] tracking-widest"
            >
              ⏻ DISCONNECT
              <span className="hidden sm:inline"> [ESC]</span>
            </button>
          </div>
        </div>
        {subtitle && (
          <div className="text-muted text-[11px] tracking-widest mt-2">
            {subtitle}
          </div>
        )}

        <div className="my-3">{children}</div>

        <div className="border-t border-border/80 pt-3 mt-4">
          <div className="flex items-center justify-between text-[10px] tracking-widest mb-1">
            <span className={danger ? 'text-danger' : 'text-muted'}>
              TRACE {TraceReadout.label(trace, fidelity)}
              {/* The per-tick climb rate and the ETA are instrument readings,
                  not atmosphere — both are what the tracker is sold for. */}
              {rate > 0 && TraceReadout.showsRate(fidelity) && (
                <span className={escalating ? 'text-danger ml-2' : 'text-muted ml-2'}>
                  ↑{rate.toFixed(1)}/t{escalating ? ' ⚠ ESCALATING' : ''}
                </span>
              )}
              {eta !== null && (
                <span className={eta <= 20 ? 'text-danger ml-2' : 'text-trace-warm ml-2'}>
                  ETA {eta}t
                </span>
              )}
              {!readable && (
                <span className="text-border-hot ml-2">· no tracker</span>
              )}
            </span>
            <span className="text-muted">
              SESSION {session?.id.slice(-6).toUpperCase()}
            </span>
          </div>
          {/* Trace-Tracker v2 — how far back along your own route they've got.
              The NetMap already draws this investigator during the post-bail
              escalation and stays free there on purpose: it's the target of the
              back-hack console (Phase 5.10), and gating a counterplay behind a
              purchase would break it. What v2 buys is seeing it DURING the
              breach, while you still have a choice about how long to stay. */}
          {tracedName && (
            <div className="flex items-center gap-2 text-[10px] tracking-widest mb-1">
              <span className="text-trace-warm">◂ TRACED TO</span>
              <span className="text-text">{tracedName}</span>
              <span className="text-muted">
                {TraceEngine.uncleanedHops(
                  session!.bounceRoute,
                  session!.logsCleaned,
                ).length}{' '}
                dirty hop
                {TraceEngine.uncleanedHops(
                  session!.bounceRoute,
                  session!.logsCleaned,
                ).length === 1
                  ? ''
                  : 's'}{' '}
                between them and you
              </span>
            </div>
          )}
          <ConnectionAnalyser />
          {session?.sentinel && <SentinelReadout sentinel={session.sentinel} />}
          {footer}
        </div>
      </div>
      </div>
    </div>
  );
}
