import { useEffect } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { useUIStore } from '../../store/uiStore';
import { useMobileStore } from '../../store/mobileStore';
import { MobileStatusBar } from './MobileStatusBar';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileSystemMenu } from './MobileSystemMenu';
import { MobileOrientationHint } from './MobileOrientationHint';
import { NetView } from './views/NetView';
import { ContractsView } from './views/ContractsView';
import { MailView } from './views/MailView';
import { MarketView } from './views/MarketView';
import { MoreView } from './views/MoreView';
import { TraceFrame } from '../os/TraceFrame';
import { TraceEscalationOverlay } from '../os/TraceEscalationOverlay';
import { ToastStack } from '../os/ToastStack';
import { MusicController } from '../os/MusicController';
import { GameOver } from '../os/GameOver';
import { GhostInterrupt } from '../os/GhostInterrupt';
import { FxLayer } from '../os/FxLayer';
import { HackSession } from '../hacking/HackSession';
import { Phishing } from '../hacking/Phishing';

/**
 * Mobile Shell (PRD #21) — the touch-first sibling of Desktop. Same engines,
 * same stores, same full-screen hack flow; a native-app metaphor (status bar +
 * full-screen tab views + bottom nav) instead of draggable windows. Selected at
 * the app root by the pointer gate; Desktop is left entirely untouched.
 */
export function MobileShell() {
  const tab = useMobileStore((s) => s.tab);
  const sessionPhase = useNetworkStore((s) => s.session?.phase);
  const traceActive = useNetworkStore((s) => s.trace.active);
  const traceProgress = useNetworkStore((s) => s.trace.progress);
  const crtEnabled = useUIStore((s) => s.crtEnabled);
  const phishingTargetId = useUIStore((s) => s.phishingTargetId);

  const hackActive =
    !!sessionPhase &&
    sessionPhase !== 'idle' &&
    sessionPhase !== 'routing' &&
    sessionPhase !== 'complete';

  // Tag the document so shared overlays (ToastStack) and global CSS can adopt
  // mobile-specific positioning + overscroll rules. Cleaned up if the layout
  // flips back to desktop (rotate / resize past the gate).
  useEffect(() => {
    document.documentElement.classList.add('mobile');
    return () => document.documentElement.classList.remove('mobile');
  }, []);

  return (
    <div
      className="mobile-shell fixed inset-0 flex flex-col bg-background overflow-hidden select-none"
      style={{ height: '100dvh' }}
    >
      <MobileStatusBar />

      <main className="flex-1 min-h-0 overflow-hidden">
        {tab === 'net' && <NetView />}
        {tab === 'contracts' && <ContractsView />}
        {tab === 'mail' && <MailView />}
        {tab === 'market' && <MarketView />}
        {tab === 'more' && <MoreView />}
      </main>

      <MobileBottomNav />

      {/* Shared device-agnostic overlays — identical to Desktop's mount set. */}
      {!hackActive && <TraceFrame fraction={traceProgress / 100} mode="idle" />}
      <FxLayer />
      <ToastStack />
      {/* Headless — soundtrack, ducking and auto-advance, same as desktop. */}
      <MusicController />
      {hackActive && <HackSession />}
      {/* Social-engineering overlay — keyed by target so each open is fresh. */}
      <Phishing key={phishingTargetId ?? 'closed'} />
      {traceActive && <TraceEscalationOverlay />}
      {!hackActive && <GhostInterrupt />}
      <MobileSystemMenu />
      <GameOver />
      <MobileOrientationHint />
      {crtEnabled && !hackActive && <div className="scanline" />}
    </div>
  );
}
