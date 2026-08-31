import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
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

/**
 * The backing every text-bearing cue draws on.
 *
 * Learned twice the hard way: `1UP`, and then the hook cues, were drawn
 * straight onto the desktop and landed on top of whatever window was beneath —
 * two layers of monospace in the same colour at the same size, and neither one
 * readable. A cue that says something needs something to say it on.
 */
function CuePanel({
  children,
  tone = 'primary',
  className = '',
  style,
}: {
  children: ReactNode;
  tone?: 'primary' | 'vance' | 'accent' | 'danger';
  className?: string;
  style?: CSSProperties;
}) {
  const border = {
    primary: 'border-primary',
    vance: 'border-vance',
    accent: 'border-accent',
    danger: 'border-danger',
  }[tone];
  return (
    <div
      className={`border-2 ${border} bg-background elev-pop font-mono ${className}`}
      style={style}
    >
      {children}
    </div>
  );
}

// ── no_exit: every window loses its way out ─────────────────────────────────

/**
 * The shell has claimed "there is no logout" since Phase 2. The window controls
 * are real DOM, so this genuinely takes them away and gives them back rather
 * than drawing a picture of it — which is why it is desktop-only.
 *
 * The first cut only faded the controls, and at 5px in the corner of a title
 * bar that was too quiet to register as anything. Now the controls go, a red
 * frame snaps around every open window to say *you cannot close this*, and the
 * cursor is X'd out — the point is felt, not just technically performed.
 */
export function NoExit({ durationMs }: { durationMs: number }) {
  const [frames, setFrames] = useState<Array<{ x: number; y: number; w: number; h: number }>>([]);

  useEffect(() => {
    const marks = document.querySelectorAll<HTMLElement>('[data-window-control]');
    marks.forEach((m) => {
      m.style.transition = 'opacity 180ms linear';
      m.style.opacity = '0';
    });
    // A frame around every window that has controls — measured live so it lands
    // exactly on the chrome, wherever the player has dragged it.
    const wins = new Set<HTMLElement>();
    marks.forEach((m) => {
      const win = m.closest<HTMLElement>('[data-window-id], .window-open') ?? m.parentElement;
      if (win) wins.add(win);
    });
    // Deliberate: these rects come from `getBoundingClientRect` on the live
    // chrome, which only exists after the commit. Measuring the DOM and
    // storing the result is what an effect is for; there is no render-time
    // expression that yields a laid-out window's position.
    // oxlint-disable-next-line react/set-state-in-effect
    setFrames(
      Array.from(wins).map((w) => {
        const r = w.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      }),
    );

    const back = window.setTimeout(() => {
      marks.forEach((m) => {
        m.style.opacity = '';
        m.style.transition = '';
      });
      setFrames([]);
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
    <div className="fixed inset-0 z-[26000] pointer-events-none" aria-hidden>
      {frames.map((f, i) => (
        <div
          key={i}
          className="absolute border-2 border-danger"
          style={{
            left: f.x - 1,
            top: f.y - 1,
            width: f.w + 2,
            height: f.h + 2,
            animation: 'fx-wipe-flicker 0.6s steps(2, end) 3',
          }}
        />
      ))}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="border-2 border-danger bg-background elev-pop px-6 py-3 fade-in">
          <span className="type-micro tracking-[0.45em] text-danger">⛔ THERE IS NO LOGOUT</span>
        </div>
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
            'linear-gradient(180deg, transparent, rgb(var(--color-primary) / 0.14) 40%, rgb(var(--color-primary) / 0.30) 50%, rgb(var(--color-primary) / 0.14) 60%, transparent)',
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
  const block = useMemo(() => Array.from({ length: 6 }, () => SOURCE_LINES).flat(), []);
  return (
    <div
      className="fixed inset-0 z-[25500] pointer-events-none overflow-hidden font-mono"
      aria-hidden
      style={{ background: 'rgb(var(--color-background) / 0.72)' }}
    >
      <div
        className="absolute inset-x-0 top-0 text-[11px] leading-[1.7] text-primary-dim/55 px-10 whitespace-pre"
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

// ── grid_tilt: the lattice stands up ────────────────────────────────────────

export function GridTilt({ durationMs }: { durationMs: number }) {
  return (
    <div className="fixed inset-0 z-[25500] pointer-events-none overflow-hidden" aria-hidden>
      <div
        className="absolute inset-0"
        style={{
          animation: `fx-grid-tilt ${durationMs}ms cubic-bezier(0.25, 0.1, 0.35, 1) forwards, fx-grid-run 620ms linear infinite`,
          // Origin high on the screen = a low horizon = a floor you fly over.
          transformOrigin: 'center 22%',
          backgroundImage:
            'linear-gradient(rgba(0,220,255,0.65) 2px, transparent 2px), linear-gradient(90deg, rgba(0,220,255,0.55) 2px, transparent 2px)',
          backgroundSize: '96px 96px',
          maskImage: 'linear-gradient(180deg, transparent 8%, #000 42%, #000 100%)',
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
  // Colour tearing, not a pink wash. A terminal handed bytes it cannot render
  // does not tint politely — it loses horizontal lock, and the channels come
  // apart at the tears.
  const tears = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        id: i,
        top: (i * 4.7 + ((i * 31) % 9)) % 100,
        h: 1 + ((i * 17) % 5),
        shift: (((i * 23) % 40) - 20) / 2,
      })),
    [],
  );
  return (
    <div className="fixed inset-0 z-[25500] pointer-events-none overflow-hidden" aria-hidden>
      <div
        className="absolute inset-0"
        style={{
          background:
            'repeating-linear-gradient(0deg, rgb(var(--color-danger) / 0.20) 0px, rgb(var(--color-accent) / 0.06) 1px, transparent 2px, transparent 4px)',
          animation: 'fx-wipe-flicker 120ms steps(2, end) infinite',
        }}
      />
      {tears.map((t) => (
        <div
          key={t.id}
          className="absolute inset-x-0"
          style={{
            top: `${t.top}vh`,
            height: `${t.h}vh`,
            transform: `translateX(${t.shift}vw)`,
            background:
              t.id % 3 === 0
                ? 'rgb(var(--color-danger) / 0.16)'
                : t.id % 3 === 1
                  ? 'rgb(var(--color-accent) / 0.13)'
                  : 'rgb(var(--color-primary) / 0.11)',
            mixBlendMode: 'screen',
          }}
        />
      ))}
      <div
        className="absolute inset-x-0 h-[26vh]"
        style={{
          background:
            'linear-gradient(180deg, transparent, rgb(var(--color-danger) / 0.22), rgb(var(--color-accent) / 0.10), transparent)',
          animation: `fx-scan-bar ${durationMs / 2.4}ms linear infinite`,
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
            'radial-gradient(120% 120% at 50% 50%, transparent 0%, rgb(var(--color-background) / 0.96) 55%)',
          animation: `fx-rise-fade ${durationMs}ms ease-out forwards`,
        }}
      />
      <div className="absolute inset-0 flex items-center justify-center">
        <CuePanel
          tone="vance"
          className="px-10 py-5 text-center"
          style={{ animation: `fx-rise-fade ${durationMs}ms ease-out forwards` }}
        >
          <div className="type-display-l text-vance tracking-[0.2em] leading-none">
            {count} HOSTS
          </div>
          <div className="h-px bg-border my-3" />
          <div className="type-micro tracking-[0.4em] text-muted whitespace-nowrap">
            THE FOG COMES OFF
          </div>
        </CuePanel>
      </div>
    </div>
  );
}

/** `idkfa` — the tools arrive, visibly. */
export function Arsenal({ durationMs }: { durationMs: number }) {
  const rows = [
    'CRACKER', 'PROXY', 'LOG', 'TRACE', 'FINANCE',
    'AI', 'WALLET', 'SOCIAL', 'LAN', 'CLOUD',
  ];
  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none flex items-center justify-center" aria-hidden>
      <CuePanel tone="vance" className="px-8 py-5">
        <div className="type-micro tracking-[0.45em] text-vance mb-3 text-center">
          FULL ARSENAL
        </div>
        <div className="h-px bg-border mb-3" />
        <div className="grid grid-cols-2 gap-x-10 gap-y-1">
          {rows.map((r, i) => (
            <div
              key={r}
              className="type-micro tracking-[0.28em] text-vance whitespace-nowrap"
              style={{
                animation: `fx-rise-fade ${durationMs}ms ease-out ${(i * durationMs) / 26}ms forwards`,
                opacity: 0,
              }}
            >
              ▸ {r} — INSTALLED
            </div>
          ))}
        </div>
      </CuePanel>
    </div>
  );
}

/** `motherlode` — the loud one looks loud. */
export function Payday({ durationMs }: { durationMs: number }) {
  const coins = useMemo(
    () =>
      // Denser and more varied than the first pass, which dropped 44 identical
      // glyphs down 44 identical columns and read as a loading spinner.
      Array.from({ length: 120 }, (_, i) => ({
        id: i,
        left: ((i * 37) % 100) + (((i * 61) % 17) - 8) / 10,
        delay: (i * 53) % Math.max(1, Math.floor(durationMs * 0.62)),
        size: 11 + ((i * 7) % 16),
        dim: (i * 13) % 5 === 0,
      })),
    [durationMs],
  );
  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none overflow-hidden" aria-hidden>
      {coins.map((c) => (
        <div
          key={c.id}
          className={`absolute font-mono ${c.dim ? 'text-vance/45' : 'text-vance'}`}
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
    <div className="fixed inset-0 z-[26000] pointer-events-none flex items-center justify-center" aria-hidden>
      <CuePanel
        tone="accent"
        className="px-10 py-6 text-center"
        style={{ animation: `fx-rise-fade ${durationMs}ms ease-out forwards` }}
      >
        <div
          className="type-display-xl text-accent inline-block leading-none"
          style={{ animation: `fx-spin ${durationMs}ms cubic-bezier(0.3, 0, 0.2, 1) forwards` }}
        >
          ◷
        </div>
        <div className="type-micro tracking-[0.5em] text-primary mt-4">{speed}× CLOCK</div>
        <div className="h-px bg-border my-3" />
        <div className="text-[10px] text-muted tracking-[0.3em] whitespace-nowrap">
          CANNOT WAIT ANY LONGER
        </div>
      </CuePanel>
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
            'radial-gradient(90% 70% at 50% 50%, rgb(var(--color-accent) / 0.10), transparent 70%)',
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
            background: 'rgb(var(--color-accent))',
            transform: `rotate(${s.r}deg)`,
            opacity: 0,
            animation: `fx-freeze-crackle ${durationMs}ms ease-out ${(s.id * 24)}ms forwards`,
          }}
        />
      ))}
      <div className="absolute inset-0 flex items-center justify-center font-mono">
        <CuePanel
          tone="accent"
          className="px-6 py-3"
          style={{ animation: `fx-rise-fade ${durationMs}ms ease-out forwards` }}
        >
          <div className="type-micro tracking-[0.5em] text-accent">TRACE FROZEN</div>
        </CuePanel>
      </div>
    </div>
  );
}
