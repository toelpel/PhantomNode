import type { ReactElement } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { useUIStore } from '../../store/uiStore';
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
import { IRC } from '../apps/IRC';
import { HackSession } from '../hacking/HackSession';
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
  const hackActive =
    !!sessionPhase &&
    sessionPhase !== 'idle' &&
    sessionPhase !== 'routing' &&
    sessionPhase !== 'complete';

  return (
    <div className="relative w-screen h-screen bg-background overflow-hidden pt-[22px]">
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
      {traceActive && <TraceEscalationOverlay />}
      <HotkeysOverlay />
      <WindowSwitcher />
      {!hackActive && <GhostInterrupt />}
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
