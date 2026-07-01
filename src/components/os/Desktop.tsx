import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { useUIStore } from '../../store/uiStore';
import { Persistence } from '../../engine/Persistence';
import { PauseMenu } from './PauseMenu';
import { Taskbar } from './Taskbar';
import { TraceHUD } from './TraceHUD';
import { TraceFrame } from './TraceFrame';
import { NewsTicker } from './NewsTicker';
import { GameOver } from './GameOver';
import { ToastStack } from './ToastStack';
import { HotkeysOverlay } from './HotkeysOverlay';
import { GhostInterrupt } from './GhostInterrupt';
import { Window } from './Window';
import { WindowSwitcher } from './WindowSwitcher';
import { Terminal } from '../apps/Terminal';
import { MailClient } from '../apps/MailClient';
import { MissionBoard } from '../apps/MissionBoard';
import { NetMap } from '../apps/NetMap';
import { SoftwareStore } from '../apps/SoftwareStore';
import { HardwareManager } from '../apps/HardwareManager';
import { StockMarket } from '../apps/StockMarket';
import { Vault } from '../apps/Vault';
import { LogViewer } from '../apps/LogViewer';
import { IRC } from '../apps/IRC';
import { HackSession } from '../hacking/HackSession';
import { Phishing } from '../hacking/Phishing';
import type { AppType } from '../../types/game';

const APP_REGISTRY: Record<AppType, () => ReactElement> = {
  terminal: () => <Terminal />,
  mail: () => <MailClient />,
  missions: () => <MissionBoard />,
  netmap: () => <NetMap />,
  store: () => <SoftwareStore />,
  hardware: () => <HardwareManager />,
  stocks: () => <StockMarket />,
  vault: () => <Vault />,
  logs: () => <LogViewer />,
  irc: () => <IRC />,
};

export function Desktop() {
  const windows = useGameStore((s) => s.windows);
  const closeWindow = useGameStore((s) => s.closeWindow);
  const focusWindow = useGameStore((s) => s.focusWindow);
  const sessionPhase = useNetworkStore((s) => s.session?.phase);
  const traceActive = useNetworkStore((s) => s.trace.active);
  const traceProgress = useNetworkStore((s) => s.trace.progress);
  const crtEnabled = useUIStore((s) => s.crtEnabled);
  const phishingTargetId = useUIStore((s) => s.phishingTargetId);
  const setAppScreen = useGameStore((s) => s.setAppScreen);
  const hackActive =
    !!sessionPhase &&
    sessionPhase !== 'idle' &&
    sessionPhase !== 'routing' &&
    sessionPhase !== 'complete';

  // ── Pause menu (GS-Slice 3, issue #17) ────────────────────────────────────
  // Esc handling and open state stay LOCAL to Desktop — Desktop only mounts
  // while `appScreen === 'playing'`, so this scopes Esc to gameplay without
  // touching App.tsx. When the menu opens we pause the clock; on close we
  // restore the exact run/pause state that was live beforehand.
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const priorPausedRef = useRef(false);

  const openPauseMenu = () => {
    priorPausedRef.current = useGameStore.getState().clock.paused;
    useGameStore.setState((s) => ({ clock: { ...s.clock, paused: true } }));
    setPauseMenuOpen(true);
  };

  const closePauseMenu = () => {
    // Restore whatever pause state was live before opening the menu.
    const prior = priorPausedRef.current;
    useGameStore.setState((s) => ({ clock: { ...s.clock, paused: prior } }));
    setPauseMenuOpen(false);
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Don't hijack Esc during a live hack minigame — those overlays own the
      // keyboard while a session is in flight.
      if (hackActive) return;
      // The phishing overlay owns Esc while open (it closes itself).
      if (useUIStore.getState().phishingTargetId) return;
      e.preventDefault();
      if (pauseMenuOpen) closePauseMenu();
      else openPauseMenu();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pauseMenuOpen, hackActive]);

  const handlePauseLoad = (slotId: string) => {
    // restore() clears the network session and resets discovered defaults; the
    // freshly-loaded clock state becomes the live run state.
    if (Persistence.load(slotId)) {
      setPauseMenuOpen(false);
    }
  };

  const handleQuitToMenu = () => {
    // Tear down in-game state so the next session starts clean: drop every
    // window, clear any active hack session + trace, then hand back to the
    // gateway menu. No page reload.
    useGameStore.setState({ windows: [], activeApp: null });
    useNetworkStore.getState().resetSession();
    setPauseMenuOpen(false);
    setAppScreen('menu');
  };

  return (
    <div className="relative w-full h-full bg-background overflow-hidden pt-[22px]">
      <NewsTicker />
      <div className="absolute top-7 left-4 text-muted text-[10px] font-mono tracking-widest pointer-events-none">
        PHANTOM_NODE.OS // v2.0.26 // gateway: gw-0001
      </div>

      {windows.map((w) => {
        const Render = APP_REGISTRY[w.app];
        return (
          <Window
            key={w.id}
            windowState={w}
            onClose={() => closeWindow(w.id)}
            onFocus={() => focusWindow(w.id)}
          >
            <Render />
          </Window>
        );
      })}

      {/* Ambient screen-edge trace frame — idle mode carries the passive
          trace on the bottom edge. The hack overlay mounts its own hack-mode
          frame, so suppress this one while a hack is live. */}
      {!hackActive && (
        <TraceFrame fraction={traceProgress / 100} mode="idle" />
      )}

      <TraceHUD />
      <ToastStack />
      <Taskbar />

      {hackActive && <HackSession />}
      {/* Keyed by target so each open starts with a fresh lure. */}
      <Phishing key={phishingTargetId ?? 'closed'} />
      {traceActive && <TraceEscalationOverlay />}
      <HotkeysOverlay />
      <WindowSwitcher />
      {!hackActive && <GhostInterrupt />}
      {pauseMenuOpen && (
        <PauseMenu
          onResume={closePauseMenu}
          onLoad={handlePauseLoad}
          onQuit={handleQuitToMenu}
        />
      )}
      <GameOver />
      {/* Scanline honours the CRT toggle and stays out of the way during a
          hack so the minigames read clean. */}
      {crtEnabled && !hackActive && <div className="scanline" />}
    </div>
  );
}

function TraceEscalationOverlay() {
  const progress = useNetworkStore((s) => s.trace.progress);
  return (
    <div className="fixed inset-0 pointer-events-none z-[15000]">
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, transparent 30%, rgba(255,51,85,0.18) 90%)',
          opacity: 0.6 + progress / 250,
          transition: 'opacity 0.4s',
        }}
      />
      <div className="absolute top-7 left-1/2 -translate-x-1/2 text-danger font-mono text-xs tracking-[0.4em] glitch glow-text-red">
        ⚠ TRACE ESCALATION · {Math.round(progress)}% · CLEAN LOGS NOW
      </div>
    </div>
  );
}
