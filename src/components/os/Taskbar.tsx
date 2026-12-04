import { useEffect, useRef, useState } from 'react';
import type { AppType } from '../../types/game';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { useLegalStore } from '../../store/legalStore';
import { FinanceEngine } from '../../engine/FinanceEngine';
import { useFinanceStore, nextPartLabel } from '../../store/financeStore';
import { LegalEngine } from '../../engine/LegalEngine';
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
 * The launcher rail, grouped by what the app is FOR. Since Phase 5.22 the rail
 * is the *single* source of truth for window management — the old parallel
 * "open-window strip" was pure redundancy (every app is a singleton window, so
 * the rail already carries open / active / minimized state) and it fought the
 * launcher for horizontal space, collapsing to a single legible chip. Removing
 * it lets each cluster breathe and hold to the four-icon shape it was designed
 * around: the rarely-touched tail of a group folds into a trailing `⋯` popover
 * so INTEL stops bulging to seven while OPS and ECON sit at four.
 *
 * Group tint is a hue *bias*, not a full recolour — the shell stays green, but
 * OPS reads cooler than ECON at a glance.
 */
interface AppEntry {
  app: AppType;
  icon: IconName;
  label: string;
}
interface LauncherGroup {
  key: string;
  label: string;
  /** Idle tint for this cluster's glyphs. */
  tint: string;
  apps: AppEntry[];
  /**
   * Apps beyond this index collapse into a trailing `⋯` popover. Omit to keep
   * the whole group inline (OPS / ECON already sit at four).
   */
  primaryCount?: number;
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
      { app: 'finance', icon: 'ledger', label: 'Ledger — rent, debt and credit' },
      { app: 'store', icon: 'store', label: 'Darknet Store — software' },
      { app: 'hardware', icon: 'hardware', label: 'Gateway — hardware' },
      { app: 'stocks', icon: 'trace', label: 'Market Terminal' },
    ],
  },
  {
    key: 'intel',
    label: 'INTEL',
    tint: 'text-[#6b7f74]',
    // The functional surfaces stay inline — mail + notices (the badge carriers),
    // intel, irc, and the Console (kept up front on request; it is the gateway
    // to the whole shell / easter-egg layer). Only the tracker and the trophy
    // case — pure atmosphere, never part of the loop — fold into the `⋯` popover.
    primaryCount: 5,
    apps: [
      { app: 'mail', icon: 'mail', label: 'Mail' },
      { app: 'notifications', icon: 'bell', label: 'Notices — re-read every notification' },
      { app: 'intel', icon: 'dossier', label: 'Intel — dossiers of who you have seen' },
      { app: 'irc', icon: 'irc', label: 'IRC Relay' },
      { app: 'terminal', icon: 'terminal', label: 'Console' },
      { app: 'music', icon: 'music', label: 'Tracker — soundtrack' },
      { app: 'achievements', icon: 'trophy', label: 'Trophies' },
    ],
  },
];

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

/** Live window state of an app, distilled to the three things the rail draws. */
interface AppWindowState {
  isOpen: boolean;
  isActive: boolean;
  isMinimized: boolean;
}

export function Taskbar() {
  const windows = useGameStore((s) => s.windows);
  const activeApp = useGameStore((s) => s.activeApp);
  const toggleAppFromLauncher = useGameStore((s) => s.toggleAppFromLauncher);
  const focusWindow = useGameStore((s) => s.focusWindow);
  const minimizeWindow = useGameStore((s) => s.minimizeWindow);
  const closeWindow = useGameStore((s) => s.closeWindow);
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
  // Gateway motion sensor: hardware you buy, reading a case you cannot change.
  const motionLevel = usePlayerStore((s) => s.hardware.motion);
  const legalStage = useLegalStore((s) => s.stage);
  const raidAtTick = useLegalStore((s) => s.raidAtTick);
  const nowTick = useGameStore((s) => s.clock.tick);
  // Upkeep is derived from live hardware rather than stored, so buying a card
  // moves the readout on the same frame the purchase lands.
  const hardware = usePlayerStore((s) => s.hardware);
  const principal = useFinanceStore((s) => s.principal);
  // The whole charge, not just the rack: carrying a loan raises the bill, and a
  // readout that quoted only the upkeep would understate what is about to be
  // taken. One authority for the sum (`billFor`), same as the mail and the
  // charge itself.
  const upkeep = FinanceEngine.billFor(hardware, principal, 0);
  const arrears = useFinanceStore((s) => s.arrears);
  const dueTick = useFinanceStore((s) => s.dueTick);
  const ticksToBill = FinanceEngine.ticksUntilDue(nowTick, dueTick);
  const billDueSoon = dueTick > 0 && FinanceEngine.isInWarnWindow(nowTick, dueTick);
  // Named, not implied: the threat has to be specific to be weighable, and the
  // taskbar is where a player looks before the mail is.
  const nextPartAtRisk = arrears > 0 ? nextPartLabel() : null;
  const proximity = LegalEngine.proximityFor({
    stage: legalStage,
    ticksToRaid: raidAtTick === null ? null : Math.max(0, raidAtTick - nowTick),
  });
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

  // At most one transient popover is open at a time: the INTEL `⋯` overflow
  // (keyed by group) or a per-icon right-click context menu (keyed by app).
  const [overflowKey, setOverflowKey] = useState<string | null>(null);
  const [ctxApp, setCtxApp] = useState<AppType | null>(null);

  // Dismiss either popover on any outside press or Escape. The toggles that
  // open them stop propagation, so opening never immediately re-closes.
  useEffect(() => {
    if (!overflowKey && !ctxApp) return;
    const dismiss = () => {
      setOverflowKey(null);
      setCtxApp(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('mousedown', dismiss);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', dismiss);
      window.removeEventListener('keydown', onKey);
    };
  }, [overflowKey, ctxApp]);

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

  const stateOf = (app: AppType): AppWindowState => {
    const win = windows.find((w) => w.app === app);
    return {
      isOpen: !!win && !win.minimized,
      isActive: !!win && !win.minimized && activeApp === win.id,
      isMinimized: !!win && win.minimized,
    };
  };

  // Scroll-wheel cycling over the rail / centre. Down = next, up = previous.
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
  const onWheelCycle = (e: React.WheelEvent) => {
    if (e.deltaY === 0) return;
    cycleWindows(e.deltaY > 0);
  };

  const activeTitle = windows.find(
    (w) => w.id === activeApp && !w.minimized,
  )?.title;

  const badgeFor = (app: AppType): number =>
    app === 'mail' ? unreadMail : app === 'notifications' ? unreadNotices : 0;

  const launch = (app: AppType) => {
    SoundEngine.uiClick();
    toggleAppFromLauncher(app);
  };

  const openContext = (app: AppType, e: React.MouseEvent) => {
    // Right-click only makes sense for a window that exists — otherwise the
    // menu would offer nothing to focus, minimize or close.
    if (!windows.some((w) => w.app === app)) return;
    e.preventDefault();
    e.stopPropagation();
    setOverflowKey(null);
    setCtxApp((cur) => (cur === app ? null : app));
  };

  const runOn =
    (app: AppType, fn: (id: string) => void) => () => {
      const win = windows.find((w) => w.app === app);
      if (win) {
        SoundEngine.uiClick();
        fn(win.id);
      }
      setCtxApp(null);
    };

  // ── One launcher tile. A *called* render function, NOT a nested component:
  // Taskbar re-renders every clock tick, and a component defined in-render gets
  // a fresh identity each time, so React would unmount/remount every tile a few
  // times a second — which flickered the hover, killed the native tooltip
  // (it never reached its show delay) and dropped clicks that landed mid-remount.
  // Inlining the JSX keeps the DOM stable across ticks.
  const renderTile = (entry: AppEntry, tint: string) => {
    const { isOpen, isActive, isMinimized } = stateOf(entry.app);
    const badge = badgeFor(entry.app);
    return (
      <div key={entry.app} className="relative">
        <button
          type="button"
          title={entry.label}
          aria-label={entry.label}
          aria-pressed={isOpen}
          onClick={(e) => {
            e.stopPropagation();
            launch(entry.app);
          }}
          onContextMenu={(e) => openContext(entry.app, e)}
          className={[
            'relative w-[26px] h-[24px] flex items-center justify-center border transition-colors',
            // The focused app is a SOLID block — the one state you must be
            // able to read from the corner of your eye.
            isActive
              ? 'border-primary bg-primary text-background'
              : isOpen
                ? 'border-primary text-primary bg-primary-ghost/25'
                : isMinimized
                  ? `border-primary/45 ${tint} hover:text-primary hover:border-primary`
                  : `border-border ${tint} hover:text-primary hover:border-primary hover:bg-surface`,
          ].join(' ')}
        >
          <Icon name={entry.icon} size={17} />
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
        {ctxApp === entry.app && (
          <WindowContextMenu
            state={stateOf(entry.app)}
            onFocus={runOn(entry.app, focusWindow)}
            onMinimize={runOn(entry.app, minimizeWindow)}
            onClose={runOn(entry.app, closeWindow)}
          />
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed bottom-0 left-0 right-0 flex items-center px-3 font-mono z-[10000] gap-2"
      style={{
        height: 38,
        background:
          'linear-gradient(180deg, #0c0f14 0%, #080a0d 45%, #06080a 100%)',
        borderTop: '1px solid rgb(var(--color-border))',
        boxShadow: '0 -1px 0 rgb(var(--color-primary) / 0.10)',
      }}
    >
      <div className="font-display text-primary font-bold text-[13px] tracking-[0.18em] leading-none pr-1">
        PHANTOM<span className="text-primary-ghost">//</span>NODE
      </div>

      {/* ── Launcher rail, grouped — the single source of truth for windows ── */}
      <div className="flex items-stretch" onWheel={onWheelCycle}>
        {GROUPS.map((group) => {
          const cut = group.primaryCount ?? group.apps.length;
          const primary = group.apps.slice(0, cut);
          const overflow = group.apps.slice(cut);
          return (
            <div
              key={group.key}
              className="flex items-center gap-[3px] px-2.5 border-l border-border first:border-l-0"
              style={{ borderLeftStyle: 'solid' }}
            >
              <span
                // Shown only from the 1600px design width up. `html` is never zoomed
                // BELOW 1 (useScreenZoom), so on a 1366 or 1280 laptop the bar has
                // its real width to live in — and with the labels in, the status
                // cluster wrapped RENT onto two lines and pushed the clock off
                // the right edge.
                className="type-micro text-muted tracking-[0.2em] pr-1 select-none hidden min-[1600px]:inline"
                aria-hidden
              >
                {group.label}
              </span>
              {primary.map((entry) => renderTile(entry, group.tint))}
              {overflow.length > 0 && (
                <OverflowButton
                  open={overflowKey === group.key}
                  tint={group.tint}
                  entries={overflow}
                  stateOf={stateOf}
                  badgeFor={badgeFor}
                  onToggle={(e) => {
                    e.stopPropagation();
                    SoundEngine.uiClick();
                    setCtxApp(null);
                    setOverflowKey((k) => (k === group.key ? null : group.key));
                  }}
                  onPick={(app) => {
                    launch(app);
                    setOverflowKey(null);
                  }}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* ── Centre: what has focus, plus the scroll-to-cycle target ─────────
          The old strip listed every open window (which the rail already shows);
          this keeps only its one non-redundant signal — the focused window's
          human-readable title — and fills the gap with purpose. */}
      <div
        className="flex-1 flex items-center justify-center min-w-0 px-3 h-full select-none"
        onWheel={onWheelCycle}
        title={
          windows.filter((w) => !w.minimized).length > 1
            ? 'Scroll to cycle windows'
            : undefined
        }
      >
        {activeTitle && (
          <span className="flex items-center gap-1.5 min-w-0 text-[10px] tracking-[0.14em] text-muted">
            <span className="text-primary-dim" aria-hidden>
              ▸
            </span>
            <span className="truncate uppercase">{activeTitle}</span>
          </span>
        )}
      </div>

      {/* ── Transport + system toggles ─────────────────────────────────── */}
      <div className="flex items-center gap-1 border-l border-border pl-2.5 shrink-0">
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
      <div className="flex items-center gap-3 border-l border-border pl-3 shrink-0">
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
        {/* The room, before the HUD. Only present if the hardware is — and
            strictly redundant: every notice and countdown fires either way
            (§8a.15). Word AND colour, never colour alone. */}
        {motionLevel > 0 && (
          <Stat
            label="PROX"
            value={LegalEngine.PROXIMITY_LABEL[proximity]}
            tone={proximity >= 3 ? 'danger' : proximity >= 1 ? 'warn' : 'idle'}
            title={`Gateway motion sensor — how close they are to the machine itself. ${LegalEngine.PROXIMITY_LABEL[proximity]}.`}
          />
        )}
        {/* What the rig costs to run, and how long until it is taken. Sits
            before HEAT because it is a deadline rather than an ambient level,
            and the cluster is ordered by urgency.

            Clicking OPENS THE LEDGER; it does not pay. The first version
            settled the bill outright, which put an irreversible transfer one
            stray click away from a readout that shows no breakdown and asks
            nothing first. An instrument may carry you to a decision — it
            should not make it on your behalf. The invoice mail was changed to
            point at ledger.exe in the same move, so the claim stays true. */}
        <Stat
          label="RENT"
          value={
            arrears > 0
              ? `¢${arrears.toLocaleString()} LATE · ${ticksToBill}t`
              : `¢${upkeep.toLocaleString()} · ${ticksToBill}t`
          }
          tone={arrears > 0 ? 'danger' : billDueSoon ? 'warn' : 'idle'}
          onClick={() => useGameStore.getState().openOrFocusApp('finance')}
          title={
            arrears > 0
              ? `¢${arrears.toLocaleString()} of gateway upkeep is late. Click to settle it — the next charge of ¢${upkeep.toLocaleString()} stays on its own schedule, ${ticksToBill} ticks out.\n\nLeft standing, the yard takes ${nextPartAtRisk} off the board.`
              : `Gateway charge — ¢${upkeep.toLocaleString()} per cycle: the rack, scaled to what is installed${principal > 0 ? `, plus ¢${FinanceEngine.interestFor(principal).toLocaleString()} interest on ¢${principal.toLocaleString()} borrowed` : ''}. Next charge in ${ticksToBill} ticks. Click to settle early.`
          }
        />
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

/**
 * The trailing `⋯` tile that folds a group's overflow apps into an upward
 * popover. Carries the same open / active tell as a real tile — a tick when
 * something inside is open, a solid fill when the focused window lives in here
 * — so folding an app away never hides that it is running.
 */
function OverflowButton({
  open,
  tint,
  entries,
  stateOf,
  badgeFor,
  onToggle,
  onPick,
}: {
  open: boolean;
  tint: string;
  entries: AppEntry[];
  stateOf: (app: AppType) => AppWindowState;
  badgeFor: (app: AppType) => number;
  onToggle: (e: React.MouseEvent) => void;
  onPick: (app: AppType) => void;
}) {
  const states = entries.map((e) => stateOf(e.app));
  const anyActive = states.some((s) => s.isActive);
  const anyOpen = states.some((s) => s.isOpen || s.isMinimized);
  const badgeTotal = entries.reduce((n, e) => n + badgeFor(e.app), 0);
  return (
    <div className="relative">
      <button
        type="button"
        title="More"
        aria-label="More apps"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onToggle}
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        className={[
          'relative w-[26px] h-[24px] flex items-center justify-center border text-[15px] leading-none transition-colors',
          open || anyActive
            ? 'border-primary bg-primary text-background'
            : anyOpen
              ? 'border-primary text-primary bg-primary-ghost/25'
              : `border-border ${tint} hover:text-primary hover:border-primary hover:bg-surface`,
        ].join(' ')}
      >
        <span className="-mt-[6px] tracking-[0.05em]">⋯</span>
        {badgeTotal > 0 && (
          <span
            className="absolute -top-[3px] -right-[3px] min-w-[11px] h-[11px] px-[2px] flex items-center justify-center text-[8px] font-bold leading-none bg-accent text-background tabular-nums"
            title={`${badgeTotal} unread`}
          >
            {badgeTotal > 9 ? '9+' : badgeTotal}
          </span>
        )}
        {!open && anyOpen && !anyActive && (
          <span
            aria-hidden
            className="absolute bottom-[-1px] left-1/2 -translate-x-1/2 w-2 h-[2px] bg-primary"
          />
        )}
      </button>
      {open && (
        <div
          role="menu"
          className="elev-pop absolute bottom-[calc(100%+7px)] left-1/2 -translate-x-1/2 z-[10001] min-w-[196px] bg-surface-raised border border-border-hot py-1"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {entries.map((entry) => {
            const { isOpen, isActive, isMinimized } = stateOf(entry.app);
            const badge = badgeFor(entry.app);
            return (
              <button
                key={entry.app}
                type="button"
                role="menuitem"
                onClick={() => onPick(entry.app)}
                className={[
                  'w-full flex items-center gap-2.5 px-3 h-8 text-left transition-colors',
                  isActive
                    ? 'text-primary bg-primary-ghost/30'
                    : isOpen
                      ? 'text-primary hover:bg-surface'
                      : isMinimized
                        ? 'text-text hover:bg-surface hover:text-primary'
                        : 'text-muted hover:bg-surface hover:text-primary',
                ].join(' ')}
              >
                <Icon name={entry.icon} size={16} />
                <span className="flex-1 text-[11px] tracking-wide truncate">
                  {entry.label}
                </span>
                {badge > 0 && (
                  <span className="min-w-[14px] h-[14px] px-1 flex items-center justify-center text-[8px] font-bold leading-none bg-accent text-background tabular-nums">
                    {badge > 9 ? '9+' : badge}
                  </span>
                )}
                {isOpen && !isActive && (
                  <span aria-hidden className="w-1.5 h-1.5 bg-primary" />
                )}
                {isMinimized && (
                  <span aria-hidden className="text-muted text-[9px]">
                    ▽
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Right-click menu for a launcher tile whose app has a window. Gives the rail
 * the one verb it otherwise can't reach — Close — plus explicit Focus /
 * Minimize, and closes a *minimized* window without first restoring it (which
 * was impossible before: the only close affordance was the window's own ×).
 */
function WindowContextMenu({
  state,
  onFocus,
  onMinimize,
  onClose,
}: {
  state: AppWindowState;
  onFocus: () => void;
  onMinimize: () => void;
  onClose: () => void;
}) {
  return (
    <div
      role="menu"
      className="elev-pop absolute bottom-[calc(100%+7px)] left-0 z-[10001] min-w-[150px] bg-surface-raised border border-border-hot py-1"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {!state.isActive && (
        <MenuRow
          label={state.isMinimized ? 'Restore' : 'Focus'}
          onClick={onFocus}
        />
      )}
      {!state.isMinimized && <MenuRow label="Minimize" onClick={onMinimize} />}
      <div className="my-1 border-t border-border" />
      <MenuRow label="Close" tone="danger" onClick={onClose} />
    </div>
  );
}

function MenuRow({
  label,
  onClick,
  tone = 'idle',
}: {
  label: string;
  onClick: () => void;
  tone?: 'idle' | 'danger';
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={[
        'w-full text-left px-3 h-7 flex items-center text-[11px] tracking-wide transition-colors',
        tone === 'danger'
          ? 'text-muted hover:bg-danger/15 hover:text-danger'
          : 'text-text hover:bg-surface hover:text-primary',
      ].join(' ')}
    >
      {label}
    </button>
  );
}

function Stat({
  label,
  value,
  tone,
  title,
  className = '',
  onClick,
}: {
  label: string;
  value: string;
  tone: 'idle' | 'warn' | 'danger';
  title: string;
  className?: string;
  /** When present the readout becomes an action — see the RENT stat. */
  onClick?: () => void;
}) {
  const toneCls =
    tone === 'danger'
      ? 'text-danger glow-text-red'
      : tone === 'warn'
        ? 'text-trace-warm'
        : 'text-text';
  const inner = (
    <>
      <span className="type-micro text-muted tracking-[0.16em]">{label}</span>
      <span className={`text-[11px] ${toneCls} ${className}`}>{value}</span>
    </>
  );
  // Most stats are instruments and stay spans. A stat that can be acted on has
  // to be a real button, or it is unreachable by keyboard — the shell pass
  // (Phase 5.13) put focus rings everywhere precisely so this is not optional.
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className="flex items-baseline gap-1 leading-none tabular-nums whitespace-nowrap hover:brightness-125"
      title={title}
    >
      {inner}
    </button>
  ) : (
    <span
      className="flex items-baseline gap-1 leading-none tabular-nums whitespace-nowrap"
      title={title}
    >
      {inner}
    </span>
  );
}
