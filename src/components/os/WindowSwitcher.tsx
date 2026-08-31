import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import type { AppType, WindowState } from '../../types/game';
import { SoundEngine } from '../../engine/SoundEngine';

const APP_ICON: Record<AppType, string> = {
  terminal: '_',
  mail: '✉',
  missions: '◉',
  netmap: '◈',
  store: '▣',
  hardware: '⬡',
  stocks: '▲',
  vault: '⛁',
  finance: '₪',
  logs: '☰',
  investigation: '⌕',
  irc: '#',
  achievements: '♛',
  music: '♫',
  intel: '⛃',
  notifications: '◔',
};

/**
 * Alt+Tab / Ctrl+Tab window cycler with an OS-style overlay. Alt+1..7 focuses
 * an app directly. The modifier key (Alt or Ctrl) must stay held while pressing
 * Tab; the selection commits when the modifier is released.
 */
export function WindowSwitcher() {
  const windows = useGameStore((s) => s.windows);
  const activeApp = useGameStore((s) => s.activeApp);
  const focusWindow = useGameStore((s) => s.focusWindow);
  const openOrFocusApp = useGameStore((s) => s.openOrFocusApp);

  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  // Snapshot the candidate list when the cycler opens so windows reordering
  // mid-cycle doesn't make selection jump under the player's fingers. State
  // rather than a ref because the snapshot is what the overlay renders, and a
  // ref read during render would paint a list React never re-rendered for.
  const [order, setOrder] = useState<WindowState[]>([]);

  useEffect(() => {
    const ordered = () => {
      // Non-minimized, sorted by zIndex desc (most recent first). Active app
      // is the head; cycling Tab moves to the next.
      const visible = windows.filter((w) => !w.minimized);
      return [...visible].sort((a, b) => b.zIndex - a.zIndex);
    };

    const beginCycle = (forward: boolean) => {
      const list = ordered();
      if (list.length === 0) return false;
      setOrder(list);
      setOpen(true);
      setIndex((cur) => {
        if (!open) {
          // First Tab while modifier held — move past the currently focused
          // window so Alt+Tab feels like "switch to the previous window."
          const activeIdx = list.findIndex((w) => w.id === activeApp);
          const start = activeIdx === -1 ? 0 : activeIdx;
          return wrap(start + (forward ? 1 : -1), list.length);
        }
        return wrap(cur + (forward ? 1 : -1), list.length);
      });
      SoundEngine.uiClick();
      return true;
    };

    const commit = () => {
      if (!open) return;
      const target = order[index];
      if (target) focusWindow(target.id);
      setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;

      // Direct app focus: Alt+1..7
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-7]$/.test(e.key)) {
        e.preventDefault();
        const apps: AppType[] = [
          'mail',
          'missions',
          'netmap',
          'store',
          'hardware',
          'stocks',
          'terminal',
        ];
        const app = apps[parseInt(e.key, 10) - 1];
        if (app) {
          SoundEngine.uiClick();
          openOrFocusApp(app);
        }
        return;
      }

      // Cycle: Alt+Q / Alt+Shift+Q. Alt+Tab is owned by Windows, Ctrl+Tab by
      // the browser — Alt+letter passes through cleanly. Hold Alt to keep the
      // switcher open and tap Q again to advance; release Alt to commit.
      if ((e.key === 'q' || e.key === 'Q') && e.altKey && !e.ctrlKey && !e.metaKey) {
        if (beginCycle(!e.shiftKey)) e.preventDefault();
        return;
      }

      // Escape cancels cycling
      if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!open) return;
      if (e.key === 'Alt' || e.key === 'Control' || e.key === 'Meta') commit();
    };

    // If the page loses focus mid-cycle, commit/cancel so we don't get stuck.
    const onBlur = () => {
      if (open) {
        setOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [windows, activeApp, focusWindow, openOrFocusApp, open, index, order]);

  if (!open) return null;
  const list = order;
  if (list.length === 0) return null;

  return (
    <div className="fixed inset-0 z-[17000] pointer-events-none flex items-center justify-center font-mono">
      <div
        className="absolute inset-0 bg-background/40 backdrop-blur-sm"
        style={{ pointerEvents: 'none' }}
      />
      <div className="relative border border-border-hot bg-surface p-4 elev-raised max-w-[92vw]">
        <div className="text-primary text-[10px] tracking-[0.4em] mb-3">
          WINDOW SWITCHER · {index + 1}/{list.length}
        </div>
        <div className="flex flex-wrap items-stretch gap-2 max-w-[720px]">
          {list.map((w, i) => {
            const isSel = i === index;
            return (
              <div
                key={w.id}
                className={[
                  'w-[140px] h-[80px] border p-2 flex flex-col justify-between',
                  isSel
                    ? 'border-primary text-primary glow-green'
                    : 'border-border text-muted',
                ].join(' ')}
                style={{ background: isSel ? '#0a1a0f' : '#0a0c0f' }}
              >
                <div className="flex items-center justify-between text-[16px]">
                  <span>{APP_ICON[w.app]}</span>
                  {isSel && <span className="text-[8px]">▶</span>}
                </div>
                <div className="text-[10px] truncate tracking-widest">
                  {w.title}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-3 text-[10px] text-muted tracking-widest">
          hold ALT · Q / SHIFT+Q to cycle · release ALT to focus · ESC to cancel
        </div>
      </div>
    </div>
  );
}

function wrap(i: number, n: number) {
  return ((i % n) + n) % n;
}
