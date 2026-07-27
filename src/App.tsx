import { useEffect, useRef } from 'react';
import { Desktop } from './components/os/Desktop';
import { MobileShell } from './components/mobile/MobileShell';
import { BootSequence } from './components/os/BootSequence';
import { StartMenu } from './components/os/StartMenu';
import { cockpitLayout } from './components/os/layout';
import { SettingsPanel } from './components/os/SettingsPanel';
import { ManualOverlay } from './components/os/ManualOverlay';
import { useGameStore } from './store/gameStore';
import { useUIStore } from './store/uiStore';
import { SoundEngine } from './engine/SoundEngine';
import { initCloudSyncFromEnv } from './engine/CloudSync';
import { useNetworkStore } from './store/networkStore';
import { useScreenZoom } from './hooks/useScreenZoom';
import { useIsMobile } from './hooks/useIsMobile';
import { useKonamiSequence } from './hooks/useKonamiSequence';

function openDefaultCockpit() {
  const open = useGameStore.getState().openWindow;
  if (useGameStore.getState().windows.length > 0) return;
  // Geometry comes from the shared layout module rather than 1600×900-era
  // literals, so the cockpit fills whatever screen it boots on and the right
  // rail is guaranteed to clear the TraceHUD strip.
  const { netmap, missions, mail } = cockpitLayout();
  open('netmap', 'netmap.exe', { id: 'netmap-boot', ...netmap });
  open('missions', 'contracts.exe', { id: 'missions-boot', ...missions });
  open('mail', 'mail.exe', { id: 'mail-boot', ...mail });
}

function App() {
  useScreenZoom();
  const isMobile = useIsMobile();
  // The previous owner's one non-typed hook. Only while playing — entering it
  // at the power-on menu would fire into a run that does not exist yet.
  useKonamiSequence(useGameStore((s) => s.appScreen) === 'playing');
  const initGameClock = useGameStore((s) => s.initGameClock);
  const stopGameClock = useGameStore((s) => s.stopGameClock);
  const appScreen = useGameStore((s) => s.appScreen);
  const togglePause = useGameStore((s) => s.togglePause);
  const toggleHotkeys = useUIStore((s) => s.toggleHotkeys);
  const applySettings = useUIStore((s) => s.applySettings);
  const previousScreen = useRef<typeof appScreen>('boot');

  useEffect(() => {
    // Push persisted settings (loaded into uiStore at module init) into the
    // audio engine + reduced-motion snapshot on boot. defaultSpeed is exposed
    // via getDefaultSpeed() for new sessions.
    applySettings();
    // Wire cloud sync to the Worker if VITE_CLOUD_SYNC_URL is set; otherwise it
    // stays disabled and the Node Transfer UI hides itself.
    initCloudSyncFromEnv();
  }, [applySettings]);

  useEffect(() => {
    // The clock runs across every screen (boot lines / menu idle / play). It is
    // idempotent (no-ops when an interval already exists), so the StrictMode
    // mount→unmount→mount cycle in dev is safe: cleanup clears the interval and
    // the second mount recreates it. (A ref-guard here would skip that recreate
    // and freeze the game clock — see the create→clear→no-recreate trap.)
    // NOTE: loading is now menu-driven (StartMenu) — no Persistence.load here.
    initGameClock();
    return () => stopGameClock();
  }, [initGameClock, stopGameClock]);

  useEffect(() => {
    // Open the default cockpit windows exactly once, on the transition into
    // 'playing' (from boot→menu→playing, or GameOver's reset back to menu).
    // The Mobile Shell has no windows, so skip the cockpit there entirely.
    if (
      !isMobile &&
      appScreen === 'playing' &&
      previousScreen.current !== 'playing'
    ) {
      openDefaultCockpit();
    }
    previousScreen.current = appScreen;
  }, [appScreen, isMobile]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      // Ignore when typing in inputs.
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        toggleHotkeys();
      }
      if (e.code === 'Space') {
        const phase = useNetworkStore.getState().session?.phase;
        const inHack =
          phase &&
          phase !== 'idle' &&
          phase !== 'routing' &&
          phase !== 'complete';
        if (!inHack) {
          e.preventDefault();
          togglePause();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [togglePause, toggleHotkeys]);

  const handleFirstInteraction = () => {
    SoundEngine.init();
  };

  return (
    <div
      className="h-full"
      onClick={handleFirstInteraction}
      onKeyDown={handleFirstInteraction}
    >
      {appScreen === 'boot' && <BootSequence />}
      {appScreen === 'menu' && <StartMenu />}
      {appScreen === 'playing' && (isMobile ? <MobileShell /> : <Desktop />)}
      {/* Global settings overlay — sits above the StartMenu and the Desktop. */}
      <SettingsPanel />
      {/* Field manual — sits above every screen (menu/boot/playing) so the same
          entry works before, during and after a run. */}
      <ManualOverlay />
    </div>
  );
}

export default App;
