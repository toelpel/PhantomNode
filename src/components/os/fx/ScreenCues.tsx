import { useEffect, useMemo, useState } from 'react';
import { useGameStore } from '../../../store/gameStore';
import { useNetworkStore } from '../../../store/networkStore';
import { SoundEngine } from '../../../engine/SoundEngine';

/**
 * The small cues.
 *
 * Grouped because each is one idea rendered once — a bar, a band, a counter, a
 * pair of eyes. The big ones (the rain, the wipe, the train, the defragmenter,
 * the scope, the trajectories, WOPR) each earn their own file.
 *
 * `degauss`, `one_pixel` and `planet` are not here at all: they distort or
 * re-tint the entire shell, which is a job for the root `data-fx` attribute
 * and a stylesheet, not for a component drawing over the top of everything.
 */

// ── no_exit: every window loses its way out ─────────────────────────────────

/**
 * The shell has claimed "there is no logout" since Phase 2. The window controls
 * are real DOM, so this genuinely takes them away and gives them back rather
 * than drawing a picture of it — which is why it is desktop-only.
 */
export function NoExit({ durationMs }: { durationMs: number }) {
  useEffect(() => {
    const marks = document.querySelectorAll<HTMLElement>('[data-window-control]');
    marks.forEach((m) => {
      m.style.transition = 'opacity 180ms linear';
      m.style.opacity = '0';
    });
    const back = window.setTimeout(() => {
      marks.forEach((m) => {
        m.style.opacity = '';
        m.style.transition = '';
      });
    }, durationMs * 0.7);
    return () => {
      clearTimeout(back);
      marks.forEach((m) => {
        m.style.opacity = '';
        m.style.transition = '';
      });
    };
  }, [durationMs]);

  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none flex items-end justify-center pb-[14vh]" aria-hidden>
      <div className="type-micro tracking-[0.45em] text-muted/70 fade-in">
        THERE IS NO LOGOUT
      </div>
    </div>
  );
}

// ── scan_in: neofetch draws itself ──────────────────────────────────────────

export function ScanIn({ durationMs }: { durationMs: number }) {
  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none overflow-hidden" aria-hidden>
      <div
        className="absolute inset-x-0 h-[10vh]"
        style={{
          background:
            'linear-gradient(180deg, transparent, rgba(51,255,153,0.14) 40%, rgba(51,255,153,0.30) 50%, rgba(51,255,153,0.14) 60%, transparent)',
          animation: `fx-scan-bar ${durationMs}ms linear forwards`,
        }}
      />
    </div>
  );
}

// ── source_wall: read the source, become the source ─────────────────────────

/**
 * A wall of source drifting behind everything. The lines are this project's own
 * vocabulary rather than lorem — a player who pauses on it should recognise the
 * machine they are inside.
 */
const SOURCE_LINES = [
  'export function effectiveSpeed(base: number, phase: HackPhase): number {',
  '  return base * dwellMultiplier(elapsed) * phaseFactor(phase);',
  '}',
  'if (BackdoorEngine.isLive(server.backdoor, tick)) session.skipBypass = true;',
  'const wear = hopWear(id, histogram);           // uses / MONITOR_THRESHOLD',
  'nemesis.observeHack(route, session.coveredHops);',
  'server.logs.push({ sourceIp: lastHop, action, player: true });',
  'const noticeAt = LogEngine.noticeAtTick(server, tick);',
  'if (trace.progress >= 100 && session) return seizeGateway();',
  'export const PERSIST_TICKS = 500;',
  'function heatMultiplier(heat: number) { return 1 + (heat / 100) * 0.5; }',
  '// the previous owner never closed his session',
  'if (def.class === "god" && !provokedGhost) nemesis.provoke(GHOST_PROVOCATION);',
  'case "cosmetic": return { applied: true };',
  'const mark = CheatEngine.escalateMark(s.mark, markFor(def.class));',
  '// PHANTOM is still running',
];

export function SourceWall({ durationMs }: { durationMs: number }) {
  const block = useMemo(() => [...SOURCE_LINES, ...SOURCE_LINES, ...SOURCE_LINES], []);
  return (
    <div
      className="fixed inset-0 z-[25500] pointer-events-none overflow-hidden font-mono"
      aria-hidden
      style={{ background: 'rgba(7, 9, 12, 0.72)' }}
    >
      <div
        className="absolute inset-x-0 top-0 text-[10px] leading-[1.55] text-primary-dim/50 px-6 whitespace-pre"
        style={{ animation: `fx-source-scroll ${durationMs}ms linear forwards` }}
      >
        {block.map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="type-micro tracking-[0.4em] text-primary/80 bg-background/80 px-4 py-2 border border-border">
          READ THE SOURCE. BECOME THE SOURCE.
        </div>
      </div>
    </div>
  );
}

// ── one_up: the arcade moment ───────────────────────────────────────────────

export function OneUp({ durationMs }: { durationMs: number }) {
  useEffect(() => {
    SoundEngine.arcadeBlip();
  }, []);
  return (
    <div
      className="fixed inset-0 z-[26000] pointer-events-none flex items-center justify-center"
      aria-hidden
      style={{ animation: `fx-arcade-border ${durationMs}ms steps(1, end) forwards` }}
    >
      {/* An opaque cabinet panel, not floating text. The first version drew
          the counter straight onto the desktop and it landed on top of the
          console's own scrollback — two layers of monospace in the same colour
          at the same size, and neither one readable. */}
      <div
        className="text-center font-mono border-2 border-primary bg-background px-10 py-6 elev-pop"
        style={{ animation: `fx-one-up-pop ${durationMs}ms steps(12, end) forwards` }}
      >
        <div className="type-display-xl text-primary tracking-[0.2em] leading-none">1UP</div>
        <div className="type-micro tracking-[0.5em] text-vance mt-3">30 LIVES</div>
        <div className="h-px bg-border my-3" />
        <div className="text-[10px] text-muted tracking-[0.35em]">YOU HAVE 1</div>
      </div>
    </div>
  );
}

// ── em_leak: the screen is a radio transmitter ──────────────────────────────

export function EmLeak({ durationMs }: { durationMs: number }) {
  return (
    <div className="fixed inset-0 z-[25500] pointer-events-none overflow-hidden" aria-hidden>
      {/* Two offset sheets that pick up what is behind them and smear it. A
          real van-Eck reconstruction is monochrome and out of registration,
          which is exactly what a saturating backdrop filter gives for free. */}
      <div
        className="absolute inset-0"
        style={{
          backdropFilter: 'grayscale(1) brightness(1.7) contrast(1.5)',
          animation: `fx-em-drift ${durationMs}ms ease-in-out forwards`,
          mixBlendMode: 'screen',
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          backdropFilter: 'grayscale(1) brightness(1.3)',
          animation: `fx-em-drift ${durationMs}ms ease-in-out ${durationMs * 0.12}ms forwards reverse`,
          mixBlendMode: 'screen',
          opacity: 0.5,
        }}
      />
      <div className="absolute top-[10vh] left-1/2 -translate-x-1/2 text-center font-mono">
        <div className="type-micro tracking-[0.45em] text-danger">
          ⌁ EM SIGNATURE ACQUIRED
        </div>
        <div className="text-[10px] text-muted tracking-widest mt-1">
          31.5 kHz H · 60 Hz V — RECONSTRUCTION 82%
        </div>
      </div>
      <div className="absolute bottom-[12vh] left-1/2 -translate-x-1/2 text-[10px] text-muted/70 tracking-widest font-mono">
        somebody outside is reading this line with you
      </div>
    </div>
  );
}

// ── grid_tilt: the lattice stands up ────────────────────────────────────────

export function GridTilt({ durationMs }: { durationMs: number }) {
  return (
    <div className="fixed inset-0 z-[25500] pointer-events-none overflow-hidden" aria-hidden>
      <div
        className="absolute inset-0"
        style={{
          animation: `fx-grid-tilt ${durationMs}ms cubic-bezier(0.4, 0, 0.2, 1) forwards`,
          transformOrigin: 'center 40%',
          backgroundImage:
            'linear-gradient(rgba(0,200,255,0.42) 1px, transparent 1px), linear-gradient(90deg, rgba(0,200,255,0.42) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'linear-gradient(180deg, transparent, #000 30%, #000 70%, transparent)',
        }}
      />
      <div className="absolute bottom-[16vh] left-1/2 -translate-x-1/2 type-micro tracking-[0.5em] text-accent fade-in">
        END OF LINE
      </div>
    </div>
  );
}

// ── urandom: the tube complains ─────────────────────────────────────────────

export function Urandom({ durationMs }: { durationMs: number }) {
  return (
    <div className="fixed inset-0 z-[25500] pointer-events-none" aria-hidden>
      <div
        className="absolute inset-0"
        style={{
          background:
            'repeating-linear-gradient(0deg, rgba(255,45,85,0.10) 0px, transparent 2px, transparent 4px)',
          animation: `fx-wipe-flicker 140ms steps(2, end) infinite`,
        }}
      />
      <div
        className="absolute inset-x-0 h-[30vh] top-1/3"
        style={{
          background:
            'linear-gradient(180deg, transparent, rgba(255,45,85,0.14), transparent)',
          animation: `fx-scan-bar ${durationMs / 2}ms linear infinite`,
        }}
      />
    </div>
  );
}

// ── the previous owner's hooks ──────────────────────────────────────────────

/** `black sheep wall` — watch the fog actually come off. */
export function FogLift({ durationMs }: { durationMs: number }) {
  const count = useNetworkStore((s) => s.discoveredServerIds.length);
  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none overflow-hidden" aria-hidden>
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 120% at 50% 50%, transparent 0%, rgba(7,9,12,0.96) 55%)',
          animation: `fx-rise-fade ${durationMs}ms ease-out forwards`,
        }}
      />
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className="text-center font-mono"
          style={{ animation: `fx-rise-fade ${durationMs}ms ease-out forwards` }}
        >
          <div className="type-display-l text-vance tracking-[0.2em]">
            {count} HOSTS
          </div>
          <div className="type-micro tracking-[0.45em] text-muted mt-2">
            THE FOG COMES OFF
          </div>
        </div>
      </div>
    </div>
  );
}

/** `idkfa` — the tools arrive, visibly. */
export function Arsenal({ durationMs }: { durationMs: number }) {
  const tools = useGameStore(() => undefined);
  void tools;
  const rows = ['CRACKER', 'PROXY', 'LOG', 'TRACE', 'FINANCE', 'AI', 'WALLET', 'SOCIAL', 'LAN', 'CLOUD'];
  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none flex items-center justify-center font-mono" aria-hidden>
      <div className="grid grid-cols-2 gap-x-8 gap-y-1">
        {rows.map((r, i) => (
          <div
            key={r}
            className="type-micro tracking-[0.3em] text-vance"
            style={{
              animation: `fx-rise-fade ${durationMs}ms ease-out ${(i * durationMs) / 24}ms forwards`,
              opacity: 0,
            }}
          >
            ▸ {r} — INSTALLED
          </div>
        ))}
      </div>
    </div>
  );
}

/** `motherlode` — the loud one looks loud. */
export function Payday({ durationMs }: { durationMs: number }) {
  const coins = useMemo(
    () =>
      Array.from({ length: 44 }, (_, i) => ({
        id: i,
        left: (i * 37) % 100,
        delay: (i * 53) % Math.max(1, Math.floor(durationMs * 0.5)),
        size: 12 + ((i * 7) % 10),
      })),
    [durationMs],
  );
  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none overflow-hidden" aria-hidden>
      {coins.map((c) => (
        <div
          key={c.id}
          className="absolute text-vance font-mono"
          style={{
            left: `${c.left}vw`,
            fontSize: c.size,
            animation: `fx-coin-fall ${durationMs * 0.8}ms linear ${c.delay}ms forwards`,
            opacity: 0,
          }}
        >
          ¢
        </div>
      ))}
    </div>
  );
}

/** `operation cwal` — the clock visibly spins up. */
export function ClockSpin({ durationMs }: { durationMs: number }) {
  const speed = useGameStore((s) => s.clock.speed);
  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none flex items-center justify-center font-mono" aria-hidden>
      <div className="text-center" style={{ animation: `fx-rise-fade ${durationMs}ms ease-out forwards` }}>
        <div
          className="type-display-xl text-accent inline-block"
          style={{ animation: `fx-spin ${durationMs}ms cubic-bezier(0.3, 0, 0.2, 1) forwards` }}
        >
          ◷
        </div>
        <div className="type-micro tracking-[0.5em] text-primary mt-3">{speed}× CLOCK</div>
        <div className="text-[10px] text-muted tracking-widest mt-1">CANNOT WAIT ANY LONGER</div>
      </div>
    </div>
  );
}

/** `iddqd` / `power overwhelming` — the trace visibly stops climbing. */
export function TraceFreeze({ durationMs }: { durationMs: number }) {
  const [shards] = useState(() =>
    Array.from({ length: 18 }, (_, i) => ({
      id: i,
      x: (i * 29) % 100,
      y: (i * 47) % 100,
      r: (i * 23) % 360,
    })),
  );
  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none overflow-hidden" aria-hidden>
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(90% 70% at 50% 50%, rgba(0,200,255,0.10), transparent 70%)',
          animation: `fx-freeze-crackle ${durationMs}ms ease-out forwards`,
        }}
      />
      {shards.map((s) => (
        <div
          key={s.id}
          className="absolute"
          style={{
            left: `${s.x}vw`,
            top: `${s.y}vh`,
            width: 34,
            height: 1,
            background: 'var(--color-accent)',
            transform: `rotate(${s.r}deg)`,
            opacity: 0,
            animation: `fx-freeze-crackle ${durationMs}ms ease-out ${(s.id * 24)}ms forwards`,
          }}
        />
      ))}
      <div className="absolute inset-0 flex items-center justify-center font-mono">
        <div
          className="type-micro tracking-[0.5em] text-accent border border-accent px-4 py-2 bg-background/80"
          style={{ animation: `fx-rise-fade ${durationMs}ms ease-out forwards` }}
        >
          TRACE FROZEN
        </div>
      </div>
    </div>
  );
}
