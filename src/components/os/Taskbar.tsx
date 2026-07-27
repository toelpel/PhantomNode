import { useEffect, useRef, useState } from 'react';
import type { AppType } from '../../types/game';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { useCheatStore } from '../../store/cheatStore';
import { CheatEngine } from '../../engine/CheatEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import { Persistence } from '../../engine/Persistence';
import { Icon, type IconName } from '../ui/Icon';

function formatClock(tick: number): string {
  const totalSeconds = tick * 60;
  const hh = Math.floor(totalSeconds / 3600) % 24;
  const mm = Math.floor(totalSeconds / 60) % 60;
  const ss = totalSeconds % 60;
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}`;
}
const pad = (n: number) => n.toString().padStart(2, '0');

/**
 * The launcher rail, grouped by what the app is FOR. Twelve undifferentiated
 * monochrome glyphs in a row were impossible to scan; three labelled clusters
 * of four turn the rail into a map you learn once and then navigate by
 * position. Group tint is a hue *bias*, not a full recolour — the shell stays
 * green, but OPS reads cooler than ECON at a glance.
 */
interface LauncherGroup {
  key: string;
  label: string;
  /** Idle tint for this cluster's glyphs. */
  tint: string;
  apps: Array<{ app: AppType; icon: IconName; label: string }>;
}

const GROUPS: LauncherGroup[] = [
  {
    key: 'ops',
    label: 'OPS',
    tint: 'text-primary-dim',
    apps: [
      { app: 'netmap', icon: 'netmap', label: 'NetMap — the world graph' },
      { app: 'missions', icon: 'mission', label: 'Contracts' },
      { app: 'logs', icon: 'log', label: 'LogViewer — scrub your footprints' },
      { app: 'investigation', icon: 'connection', label: 'Investigation board' },
    ],
  },
  {
    key: 'econ',
    label: 'ECON',
    tint: 'text-[#0e7f96]',
    apps: [
      { app: 'vault', icon: 'wallet', label: 'Vault — stolen assets' },
      { app: 'store', icon: 'store', label: 'Darknet Store — software' },
      { app: 'hardware', icon: 'hardware', label: 'Gateway — hardware' },
      { app: 'stocks', icon: 'trace', label: 'Market Terminal' },
    ],
  },
  {
    key: 'intel',
    label: 'INTEL',
    tint: 'text-[#6b7f74]',
    apps: [
      { app: 'mail', icon: 'mail', label: 'Mail' },
      { app: 'notifications', icon: 'bell', label: 'Notices — re-read every notification' },
      { app: 'intel', icon: 'connection', label: 'Intel — dossiers of who you have seen' },
      { app: 'irc', icon: 'irc', label: 'IRC Relay' },
      { app: 'music', icon: 'music', label: 'Tracker — soundtrack' },
      { app: 'achievements', icon: 'trophy', label: 'Trophies' },
      { app: 'terminal', icon: 'terminal', label: 'Console' },
    ],
  },
];

/**
 * Distinct 3-letter codes for the compact window strip. `app.slice(0,3)` was
 * not injective — `store` and `stocks` both rendered as "STO", so two of the
 * chips in a busy strip were indistinguishable.
 */
const APP_CODE: Record<AppType, string> = {
  netmap: 'NET',
  missions: 'CON',
  logs: 'LOG',
  investigation: 'INV',
  vault: 'VLT',
  store: 'SHP',
  hardware: 'GWY',
  stocks: 'MKT',
  mail: 'MSG',
  irc: 'IRC',
  achievements: 'TRO',
  terminal: 'TTY',
  music: 'TRK',
  intel: 'DOS',
  notifications: 'NTC',
};

const SPEEDS = [1, 2, 4] as const;

/**
 * Returns a one-shot animation class whenever `value` changes, so credits /
 * rep / heat visibly *react* instead of silently swapping digits. Direction
 * matters: money going up should not look like heat going up.
 */
function useValueFlash(value: number): string {
  const prev = useRef(value);
  const [cls, setCls] = useState('');
  useEffect(() => {
    if (value === prev.current) return;
    const up = value > prev.current;
    prev.current = value;
    setCls(up ? 'value-up' : 'value-down');
    const t = setTimeout(() => setCls(''), 520);
    return () => clearTimeout(t);
  }, [value]);
  return cls;
}

export function Taskbar() {
  const windows = useGameStore((s) => s.windows);
  const activeApp = useGameStore((s) => s.activeApp);
  const toggleMinimize = useGameStore((s) => s.toggleMinimize);
  const toggleAppFromLauncher = useGameStore((s) => s.toggleAppFromLauncher);
  const focusWindow = useGameStore((s) => s.focusWindow);
  const tick = useGameStore((s) => s.clock.tick);
  const speed = useGameStore((s) => s.clock.speed);
  const paused = useGameStore((s) => s.clock.paused);
  const togglePause = useGameStore((s) => s.togglePause);
  const setSpeed = useGameStore((s) => s.setSpeed);
  const credits = useGameStore((s) => s.credits);
  const unreadMail = useGameStore(
    (s) => s.mail.filter((m) => !m.read && !m.archived && !m.outgoing).length,
  );
  const rating = usePlayerStore((s) => s.rating);
  const heat = usePlayerStore((s) => s.heat);
  const toggleHotkeys = useUIStore((s) => s.toggleHotkeys);
  const pushToast = useUIStore((s) => s.pushToast);
  const unreadNotices = useUIStore(
    (s) => s.notifications.filter((n) => !n.seen).length,
  );
  const crtEnabled = useUIStore((s) => s.crtEnabled);
  const toggleCrt = useUIStore((s) => s.toggleCrt);

  const creditFlash = useValueFlash(credits);
  const repFlash = useValueFlash(rating);
  const heatFlash = useValueFlash(Math.round(heat));

  // What the previous owner's hooks are currently holding open. Only one chip:
  // the status cluster is already three readouts wide, and a live trace freeze
  // is the one a player needs to see counting down. Banked lives and layer
  // skips fall back to it when nothing is running.
  const immuneUntil = useCheatStore((s) => s.traceImmuneUntilTick);
  const extraLives = useCheatStore((s) => s.extraLives);
  const layerSkips = useCheatStore((s) => s.pendingLayerSkips);
  const immuneLeft = CheatEngine.remainingTicks(immuneUntil, tick);
  const hookReadout = immuneLeft
    ? {
        value: `${immuneLeft}t`,
        title: `Debug hook live — the trace is frozen for ${immuneLeft} more tick(s).`,
      }
    : extraLives || layerSkips
      ? {
          value: `${extraLives}L·${layerSkips}S`,
          title: `Banked by the previous owner's hooks: ${extraLives} gateway seizure(s) survivable, ${layerSkips} security layer(s) skippable.`,
        }
      : null;

  const doSave = () => {
    SoundEngine.uiClick();
    const ok = Persistence.save();
    pushToast({
      kind: ok ? 'success' : 'warning',
      title: ok ? 'STATE SAVED' : 'SAVE FAILED',
      ttl: 2500,
    });
  };

  // Scroll-wheel cycling over the window strip. Down = next, up = previous.
  const cycleWindows = (forward: boolean) => {
    const visible = windows.filter((w) => !w.minimized);
    if (visible.length < 2) return;
    const ordered = [...visible].sort((a, b) => b.zIndex - a.zIndex);
    const activeIdx = ordered.findIndex((w) => w.id === activeApp);
    const start = activeIdx === -1 ? 0 : activeIdx;
    const next =
      ordered[(start + (forward ? 1 : -1) + ordered.length) % ordered.length];
    if (next) {
      SoundEngine.uiClick();
      focusWindow(next.id);
    }
  };

  // Past five open windows, titles truncate to unreadable stubs
  // ("> darkm…", "> gat…"). Beyond that threshold the strip switches to
  // compact chips carrying just the app tag, with the full title in the
  // tooltip — legible at any count.
  const compactStrip = windows.length > 5;

  const badgeFor = (app: AppType): number =>
    app === 'mail' ? unreadMail : app === 'notifications' ? unreadNotices : 0;

  return (
    <div
      className="fixed bottom-0 left-0 right-0 flex items-center px-3 font-mono z-[10000] gap-2"
      style={{
        height: 38,
        background:
          'linear-gradient(180deg, #0c0f14 0%, #080a0d 45%, #06080a 100%)',
        borderTop: '1px solid #232b38',
        boxShadow: '0 -1px 0 rgba(51,255,153,0.10)',
      }}
    >
      <div className="font-display text-primary font-bold text-[13px] tracking-[0.18em] leading-none pr-1">
        PHANTOM<span className="text-primary-ghost">//</span>NODE
      </div>

      {/* ── Launcher rail, grouped ─────────────────────────────────────── */}
      <div className="flex items-stretch">
        {GROUPS.map((group) => (
          <div
            key={group.key}
            className="flex items-center gap-[3px] px-2.5 border-l border-border first:border-l-0"
            style={{ borderLeftStyle: 'solid' }}
          >
            <span
              className="type-micro text-muted tracking-[0.2em] pr-1 select-none hidden xl:inline"
              aria-hidden
            >
              {group.label}
            </span>
            {group.apps.map(({ app, icon, label }) => {
              const win = windows.find((w) => w.app === app);
              const isActive = !!win && !win.minimized && activeApp === win.id;
              const isOpen = !!win && !win.minimized;
              const isMinimized = !!win && win.minimized;
              const badge = badgeFor(app);
              return (
                <button
                  key={app}
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-pressed={isOpen}
                  onClick={() => {
                    SoundEngine.uiClick();
                    toggleAppFromLauncher(app);
                  }}
                  className={[
                    'relative w-[26px] h-[24px] flex items-center justify-center border transition-colors',
                    // The focused app is a SOLID block — the one state you must
                    // be able to read from the corner of your eye.
                    isActive
                      ? 'border-primary bg-primary text-background'
                      : isOpen
                        ? 'border-primary text-primary bg-primary-ghost/25'
                        : isMinimized
                          ? `border-primary/45 ${group.tint} hover:text-primary hover:border-primary`
                          : `border-border ${group.tint} hover:text-primary hover:border-primary hover:bg-surface`,
                  ].join(' ')}
                >
                  <Icon name={icon} size={17} />
                  {badge > 0 && (
                    <span
                      className="absolute -top-[3px] -right-[3px] min-w-[11px] h-[11px] px-[2px] flex items-center justify-center text-[8px] font-bold leading-none bg-accent text-background tabular-nums"
                      title={`${badge} unread`}
                    >
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                  {/* Open-window tick under the tile — survives the active fill. */}
                  {isOpen && !isActive && (
                    <span
                      aria-hidden
                      className="absolute bottom-[-1px] left-1/2 -translate-x-1/2 w-2 h-[2px] bg-primary"
                    />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* ── Open-window strip ──────────────────────────────────────────── */}
      <div
        className="flex-1 flex items-center gap-1 overflow-hidden px-2 min-w-0 border-l border-border"
        title="Scroll to cycle windows"
        onWheel={(e) => {
          if (e.deltaY === 0) return;
          e.preventDefault();
          cycleWindows(e.deltaY > 0);
        }}
      >
        {windows.map((w) => {
          const isActive = activeApp === w.id && !w.minimized;
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => toggleMinimize(w.id)}
              className={[
                'h-[22px] border text-[10px] tracking-wider flex items-center gap-1 flex-shrink-0 transition-colors',
                compactStrip ? 'px-1.5' : 'px-2 max-w-[170px]',
                isActive
                  ? 'border-primary text-primary bg-primary-ghost/30'
                  : w.minimized
                    ? 'border-border text-muted hover:text-primary hover:border-primary'
                    : 'border-border text-text hover:text-primary hover:border-primary',
              ].join(' ')}
              title={w.minimized ? `${w.title} (minimized)` : w.title}
            >
              <span
                className={
                  w.minimized ? 'text-muted' : isActive ? 'text-primary' : 'text-primary-dim'
                }
                aria-hidden
              >
                {w.minimized ? '·' : '▸'}
              </span>
              {compactStrip ? (
                <span className="tracking-[0.1em]">{APP_CODE[w.app]}</span>
              ) : (
                <span className="truncate">{w.title}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Transport + system toggles ─────────────────────────────────── */}
      <div className="flex items-center gap-1 border-l border-border pl-2.5">
        <button
          type="button"
          title="Pause / Resume (Space)"
          aria-label="Pause or resume"
          onClick={() => {
            SoundEngine.uiClick();
            togglePause();
          }}
          className={[
            'w-7 h-[24px] flex items-center justify-center text-[10px] border tracking-widest transition-colors',
            paused
              ? 'border-warn text-warn bg-warn/10'
              : 'border-border text-muted hover:text-primary hover:border-primary',
          ].join(' ')}
        >
          {paused ? '▶' : '❚❚'}
        </button>
        <div className="flex items-center">
          {SPEEDS.map((s) => {
            const on = speed === s && !paused;
            return (
              <button
                key={s}
                type="button"
                onClick={() => {
                  SoundEngine.uiClick();
                  setSpeed(s);
                }}
                className={[
                  'w-[26px] h-[24px] flex items-center justify-center text-[10px] border -ml-px first:ml-0 tracking-wider transition-colors',
                  on
                    ? 'border-primary text-background bg-primary z-10'
                    : 'border-border text-muted hover:text-primary hover:border-primary',
                ].join(' ')}
                title={`Speed ${s}×`}
                aria-pressed={on}
              >
                {s}×
              </button>
            );
          })}
        </div>
        <button
          type="button"
          title="Save state"
          aria-label="Save state"
          onClick={doSave}
          className="w-7 h-[24px] flex items-center justify-center text-[11px] border border-border text-muted hover:text-accent hover:border-accent transition-colors"
        >
          ⤓
        </button>
        <button
          type="button"
          title={crtEnabled ? 'CRT effects: ON' : 'CRT effects: OFF'}
          aria-pressed={crtEnabled}
          onClick={() => {
            SoundEngine.uiClick();
            toggleCrt();
          }}
          className={[
            'w-9 h-[24px] flex items-center justify-center text-[9px] border tracking-[0.12em] transition-colors',
            crtEnabled
              ? 'border-primary text-primary bg-primary-ghost/25'
              : 'border-border text-muted hover:text-accent hover:border-accent',
          ].join(' ')}
        >
          CRT
        </button>
        <button
          type="button"
          title="Help / hotkeys (?)"
          aria-label="Help and hotkeys"
          onClick={() => {
            SoundEngine.uiClick();
            toggleHotkeys();
          }}
          className="w-7 h-[24px] flex items-center justify-center text-[11px] border border-border text-muted hover:text-accent hover:border-accent transition-colors"
        >
          ?
        </button>
      </div>

      {/* ── Status cluster ─────────────────────────────────────────────────
          Three tiers of hierarchy: the clock is the loudest (it is the
          pressure), credits second (it is the score), heat/rep are ambient
          until they matter. */}
      <div className="flex items-center gap-3 border-l border-border pl-3">
        {/* A live debug hook reads out here rather than in the TraceHUD: that
            instrument renders at exactly HUD_HEIGHT and the cockpit reserves
            against the same constant, so an extra row there would overflow its
            own box (CLAUDE.md — HUD_HEIGHT is self-enforcing). */}
        {hookReadout && (
          <Stat
            label="HOOK"
            value={hookReadout.value}
            tone="warn"
            title={hookReadout.title}
          />
        )}
        <Stat
          label="HEAT"
          value={Math.round(heat).toString().padStart(2, '0')}
          className={heatFlash}
          tone={heat >= 67 ? 'danger' : heat >= 34 ? 'warn' : 'idle'}
          title="Law-enforcement heat — carries across hacks, speeds the trace, decays slowly. Runs hot and they burn your best tool."
        />
        <Stat
          label="REP"
          value={rating.toString().padStart(2, '0')}
          className={repFlash}
          tone="idle"
          title="Reputation — gates which contracts you are offered."
        />
        <span
          className={`font-display text-[15px] font-semibold leading-none tabular-nums text-accent ${creditFlash}`}
          title="Credits on hand"
        >
          ¢{credits.toLocaleString()}
        </span>
        <span
          className={[
            'font-display text-[16px] font-semibold leading-none tabular-nums pl-1',
            paused
              ? 'text-warn opacity-70'
              : 'text-primary glow-text-green phosphor',
          ].join(' ')}
          title="Gateway clock — 1 tick = 1 in-game minute"
        >
          {formatClock(tick)}
        </span>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
  title,
  className = '',
}: {
  label: string;
  value: string;
  tone: 'idle' | 'warn' | 'danger';
  title: string;
  className?: string;
}) {
  const toneCls =
    tone === 'danger'
      ? 'text-danger glow-text-red'
      : tone === 'warn'
        ? 'text-trace-warm'
        : 'text-text';
  return (
    <span
      className="flex items-baseline gap-1 leading-none tabular-nums"
      title={title}
    >
      <span className="type-micro text-muted tracking-[0.16em]">{label}</span>
      <span className={`text-[11px] ${toneCls} ${className}`}>{value}</span>
    </span>
  );
}
