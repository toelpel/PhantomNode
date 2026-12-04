import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { useUIStore } from '../../store/uiStore';
import { Persistence } from '../../engine/Persistence';
import { PauseMenu } from './PauseMenu';
import { DesktopSubstrate } from './DesktopSubstrate';
import { Taskbar } from './Taskbar';
import { TraceHUD } from './TraceHUD';
import { TraceFrame } from './TraceFrame';
import { TraceEscalationOverlay } from './TraceEscalationOverlay';
import { NewsTicker } from './NewsTicker';
import { GameOver } from './GameOver';
import { LegalNotice } from './LegalNotice';
import { ToastStack } from './ToastStack';
import { HotkeysOverlay } from './HotkeysOverlay';
import { GhostInterrupt } from './GhostInterrupt';
import { FxLayer } from './FxLayer';
import { Window } from './Window';
import { WindowSwitcher } from './WindowSwitcher';
import { Terminal } from '../apps/Terminal';
import { MailClient } from '../apps/MailClient';
import { MissionBoard } from '../apps/MissionBoard';
import { NetMap } from '../apps/NetMap';
import { SoftwareStore } from '../apps/SoftwareStore';
import { HardwareManager } from '../apps/HardwareManager';
import { StockMarket } from '../apps/StockMarket';
import { Finance } from '../apps/Finance';
import { Vault } from '../apps/Vault';
import { LogViewer } from '../apps/LogViewer';
import { IRC } from '../apps/IRC';
import { Achievements } from '../apps/Achievements';
import { Investigation } from '../apps/Investigation';
import { Intel } from '../apps/Intel';
import { NotificationLog } from '../apps/NotificationLog';
import { MusicPlayer } from '../apps/MusicPlayer';
import { MusicController } from './MusicController';
import { HackSession } from '../hacking/HackSession';
import { Phishing } from '../hacking/Phishing';
import { ColdApproach } from '../hacking/ColdApproach';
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
  finance: () => <Finance />,
  logs: () => <LogViewer />,
  irc: () => <IRC />,
  achievements: () => <Achievements />,
  investigation: () => <Investigation />,
  intel: () => <Intel />,
  notifications: () => <NotificationLog />,
  music: () => <MusicPlayer />,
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
  const coldTargetId = useUIStore((s) => s.coldTargetId);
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
      // Same for the cold-approach window — Esc closes the image, not the game.
      if (useUIStore.getState().coldTargetId) return;
      // One Escape closes ONE layer. Settings, the manual, the hotkey sheet and
      // any confirm dialog each close themselves; without this the same
      // keypress ALSO opened the pause menu behind them, so backing out of the
      // manual left the game paused under a menu nobody asked for.
      const ui = useUIStore.getState();
      if (ui.manualOpen || ui.settingsOpen || ui.showHotkeys) return;
      if (document.querySelector('[data-esc-owner]')) return;
      e.preventDefault();
      if (pauseMenuOpen) closePauseMenu();
      else openPauseMenu();
    };
    // Capture phase, so the overlay flags above are read BEFORE the overlays'
    // own (bubble) handlers clear them — in bubble order the manual had already
    // closed by the time this ran, and the check saw nothing open.
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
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
      {/* Wallpaper substrate — sits under every window. The passive trace
          bleeds a danger wash into it, so the room reacts before the HUD. */}
      <DesktopSubstrate crt={crtEnabled} heat={traceProgress / 100} />

      <NewsTicker />
      <div className="absolute top-7 left-4 pointer-events-none select-none">
        <div className="flex items-baseline gap-2 type-micro font-mono tracking-[0.22em]">
          <span className="text-primary-dim">PHANTOM_NODE.OS</span>
          <span className="text-border">//</span>
          <span className="text-muted">v2.0.26</span>
          <span className="text-border">//</span>
          <span className="text-muted">gw-0001</span>
        </div>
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
      {/* Shell easter-egg cues. Pointer-transparent, single slot, and cleared
          the moment a hack starts. */}
      <FxLayer />
      <ToastStack />
      <Taskbar />
      {/* Headless — the soundtrack keeps playing when tracker.exe is closed. */}
      <MusicController />

      {hackActive && <HackSession />}
      {/* Keyed by target so each open starts with a fresh lure. */}
      <Phishing key={phishingTargetId ?? 'closed'} />
      {/* Keyed by target so each image opens on its own scrollback. */}
      <ColdApproach key={coldTargetId ?? 'cold-closed'} />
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
      <LegalNotice />
      <GameOver />
      {/* CRT stack honours the toggle and stays out of the way during a hack so
          the minigames read clean. Glass (vignette + sheen) sits under the
          raster; the refresh bleed drifts beneath both. */}
      {crtEnabled && !hackActive && (
        <>
          <div className="crt-bleed" />
          <div className="crt-glass" />
          <div className="scanline" />
        </>
      )}
    </div>
  );
}
