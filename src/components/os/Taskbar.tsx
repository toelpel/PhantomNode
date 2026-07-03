import type { AppType } from '../../types/game';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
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

const APP_ICONS: Array<{ app: AppType; icon: IconName; label: string }> = [
  { app: 'mail', icon: 'mail', label: 'Mail' },
  { app: 'missions', icon: 'mission', label: 'Contracts' },
  { app: 'netmap', icon: 'netmap', label: 'NetMap' },
  { app: 'vault', icon: 'wallet', label: 'Vault' },
  { app: 'store', icon: 'store', label: 'Darknet Store' },
  { app: 'hardware', icon: 'hardware', label: 'Gateway' },
  { app: 'stocks', icon: 'trace', label: 'Market' },
  { app: 'logs', icon: 'log', label: 'LogViewer' },
  { app: 'investigation', icon: 'connection', label: 'Investigation' },
  { app: 'irc', icon: 'irc', label: 'IRC Relay' },
  { app: 'achievements', icon: 'trophy', label: 'Trophies' },
  { app: 'terminal', icon: 'terminal', label: 'Console' },
];

const SPEEDS = [1, 2, 4] as const;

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
  const rating = usePlayerStore((s) => s.rating);
  const heat = usePlayerStore((s) => s.heat);
  const toggleHotkeys = useUIStore((s) => s.toggleHotkeys);
  const pushToast = useUIStore((s) => s.pushToast);
  const crtEnabled = useUIStore((s) => s.crtEnabled);
  const toggleCrt = useUIStore((s) => s.toggleCrt);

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

  return (
    <div
      className="fixed bottom-0 left-0 right-0 flex items-center px-3 font-mono z-[10000] gap-3"
      style={{
        height: 36,
        background: '#080a0d',
        borderTop: '1px solid #1e2430',
      }}
    >
      <div className="text-primary font-bold text-sm tracking-[0.2em]">
        PHANTOM<span className="text-muted">//</span>NODE
      </div>

      <div className="flex items-center gap-1 pl-3 border-l border-border">
        {APP_ICONS.map(({ app, icon, label }) => {
          const win = windows.find((w) => w.app === app);
          const isActive = !!win && !win.minimized && activeApp === win.id;
          const isMinimized = !!win && win.minimized;
          return (
            <button
              key={app}
              type="button"
              title={label}
              onClick={() => {
                SoundEngine.uiClick();
                toggleAppFromLauncher(app);
              }}
              className={[
                'w-7 h-6 flex items-center justify-center border transition-colors',
                isActive
                  ? 'border-primary text-primary bg-background'
                  : isMinimized
                    ? 'border-primary/60 text-primary/70 hover:text-primary hover:border-primary'
                    : win
                      ? 'border-primary text-primary'
                      : 'border-border text-muted hover:text-primary hover:border-primary',
              ].join(' ')}
            >
              <Icon name={icon} size={15} />
            </button>
          );
        })}
      </div>

      <div
        className="flex-1 flex items-center gap-1 overflow-hidden px-2"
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
                'px-2 h-6 border text-[10px] truncate max-w-[160px] tracking-wider',
                isActive
                  ? 'border-primary text-primary bg-background'
                  : w.minimized
                    ? 'border-border text-muted hover:text-primary hover:border-primary'
                    : 'border-border text-accent hover:text-primary hover:border-primary',
              ].join(' ')}
              title={w.title}
            >
              {w.minimized ? '· ' : '> '}
              {w.title}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-1 border-l border-border pl-3">
        <button
          type="button"
          title="Pause / Resume (Space)"
          onClick={() => {
            SoundEngine.uiClick();
            togglePause();
          }}
          className={[
            'w-7 h-6 flex items-center justify-center text-[10px] border tracking-widest',
            paused
              ? 'border-[#ffaa00] text-[#ffaa00]'
              : 'border-border text-muted hover:text-primary hover:border-primary',
          ].join(' ')}
        >
          {paused ? '▶' : '||'}
        </button>
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              setSpeed(s);
            }}
            className={[
              'w-7 h-6 flex items-center justify-center text-[10px] border tracking-widest',
              speed === s && !paused
                ? 'border-primary text-primary glow-green'
                : 'border-border text-muted hover:text-primary hover:border-primary',
            ].join(' ')}
            title={`Speed ${s}×`}
          >
            {s}×
          </button>
        ))}
        <button
          type="button"
          title="Save state"
          onClick={doSave}
          className="w-7 h-6 flex items-center justify-center text-[10px] border border-border text-muted hover:text-accent hover:border-accent tracking-widest"
        >
          ⤓
        </button>
        <button
          type="button"
          title={crtEnabled ? 'CRT scanline: ON' : 'CRT scanline: OFF'}
          aria-pressed={crtEnabled}
          onClick={() => {
            SoundEngine.uiClick();
            toggleCrt();
          }}
          className={[
            'w-7 h-6 flex items-center justify-center text-[10px] border tracking-widest',
            crtEnabled
              ? 'border-primary text-primary'
              : 'border-border text-muted hover:text-accent hover:border-accent',
          ].join(' ')}
        >
          CRT
        </button>
        <button
          type="button"
          title="Help / hotkeys"
          onClick={() => {
            SoundEngine.uiClick();
            toggleHotkeys();
          }}
          className="w-7 h-6 flex items-center justify-center text-[10px] border border-border text-muted hover:text-accent hover:border-accent tracking-widest"
        >
          ?
        </button>
      </div>

      <div className="flex items-center gap-4 text-[11px]">
        <span
          title="Law-enforcement heat — carries across hacks, speeds the trace, decays slowly. Runs hot and they burn your best tool."
          className={
            heat >= 67
              ? 'text-danger glow-text-red'
              : heat >= 34
                ? 'text-[#ffaa00]'
                : 'text-muted'
          }
        >
          HEAT {Math.round(heat).toString().padStart(2, '0')}
        </span>
        <span className="text-accent">REP {rating.toString().padStart(2, '0')}</span>
        <span className="text-accent">¢ {credits.toLocaleString()}</span>
        <span
          className={[
            'font-display text-[15px] font-semibold leading-none tabular-nums',
            paused ? 'text-primary opacity-50' : 'text-primary glow-text-green',
          ].join(' ')}
          title="Gateway clock — 1 tick = 1 in-game minute"
        >
          {formatClock(tick)}
        </span>
      </div>
    </div>
  );
}
