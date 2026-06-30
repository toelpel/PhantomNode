import { useEffect, useRef } from 'react';
import { Desktop } from './components/os/Desktop';
import { BootSequence } from './components/os/BootSequence';
import { useGameStore } from './store/gameStore';
import { useUIStore } from './store/uiStore';
import { SoundEngine } from './engine/SoundEngine';
import { Persistence } from './engine/Persistence';
import { useNetworkStore } from './store/networkStore';
import { useScreenZoom } from './hooks/useScreenZoom';

function openDefaultCockpit() {
  const open = useGameStore.getState().openWindow;
  if (useGameStore.getState().windows.length > 0) return;
  open('netmap', 'netmap.exe', {
    id: 'netmap-boot',
    x: 40,
    y: 50,
    width: 980,
    height: 580,
  });
  open('missions', 'contracts.exe', {
    id: 'missions-boot',
    x: 1040,
    y: 50,
    width: 540,
    height: 460,
  });
  open('mail', 'mail.exe', {
    id: 'mail-boot',
    x: 1040,
    y: 520,
    width: 540,
    height: 200,
  });
}

function App() {
  useScreenZoom();
  const initGameClock = useGameStore((s) => s.initGameClock);
  const stopGameClock = useGameStore((s) => s.stopGameClock);
  const booted = useGameStore((s) => s.booted);
  const togglePause = useGameStore((s) => s.togglePause);
  const toggleHotkeys = useUIStore((s) => s.toggleHotkeys);
  const initialised = useRef(false);
  const previousBooted = useRef(false);

  useEffect(() => {
    if (initialised.current) return;
    initialised.current = true;
    // Attempt to resume from disk before starting clock.
    Persistence.load();
    initGameClock();
    return () => stopGameClock();
  }, [initGameClock, stopGameClock]);

  useEffect(() => {
    if (booted && !previousBooted.current) {
      openDefaultCockpit();
    }
    previousBooted.current = booted;
  }, [booted]);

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
    <div onClick={handleFirstInteraction} onKeyDown={handleFirstInteraction}>
      {!booted && <BootSequence onBooted={() => undefined} />}
      <Desktop />
    </div>
  );
}

export default App;
