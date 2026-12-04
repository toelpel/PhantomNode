import { useState } from 'react';
import { useUIStore } from '../../../store/uiStore';
import { useMobileStore } from '../../../store/mobileStore';
import { usePwaStore } from '../../../store/pwaStore';
import { SoundEngine } from '../../../engine/SoundEngine';
import { Icon, type IconName } from '../../ui/Icon';
import { IRC } from '../../apps/IRC';
import { Terminal } from '../../apps/Terminal';
import { LogViewer } from '../../apps/LogViewer';
import { Achievements } from '../../apps/Achievements';
import { Investigation } from '../../apps/Investigation';
import { MusicPlayer } from '../../apps/MusicPlayer';
import { Finance } from '../../apps/Finance';
import { Intel } from '../../apps/Intel';
import { NotificationLog } from '../../apps/NotificationLog';
import { MobileView } from '../MobileView';

type Sub =
  | 'irc'
  | 'terminal'
  | 'logs'
  | 'achievements'
  | 'investigation'
  | 'music'
  | 'finance'
  | 'intel'
  | 'notifications';
const SUB_TITLE: Record<Sub, string> = {
  irc: 'IRC RELAY',
  terminal: 'CONSOLE',
  logs: 'LOG VIEWER',
  achievements: 'TROPHY CASE',
  investigation: 'INVESTIGATION',
  music: 'TRACKER',
  finance: 'LEDGER',
  intel: 'INTEL',
  notifications: 'NOTICES',
};

/**
 * Overflow hub for the less-frequent apps so the primary tabs stay uncluttered.
 * IRC / Console / LogViewer open full-screen with a back button (reusing the
 * desktop components); Settings and the System menu route through the shared
 * overlays.
 */
export function MoreView() {
  const [sub, setSub] = useState<Sub | null>(null);
  const openSettings = useUIStore((s) => s.openSettings);
  const openManual = useUIStore((s) => s.openManual);
  const openSystemMenu = useMobileStore((s) => s.openSystemMenu);
  const canInstall = usePwaStore((s) => !!s.deferredPrompt && !s.installed);
  const promptInstall = usePwaStore((s) => s.promptInstall);

  if (sub) {
    return (
      <MobileView
        title={SUB_TITLE[sub]}
        right={
          <button
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              setSub(null);
            }}
            className="tap h-7 px-2 -mr-1 border border-border text-muted type-micro tracking-widest active:text-primary active:border-primary"
          >
            ‹ BACK
          </button>
        }
      >
        <div className="h-full">
          {sub === 'irc' && <IRC />}
          {sub === 'terminal' && <Terminal />}
          {sub === 'logs' && <LogViewer />}
          {sub === 'finance' && <Finance />}
          {sub === 'achievements' && <Achievements />}
          {sub === 'investigation' && <Investigation />}
          {sub === 'music' && <MusicPlayer />}
          {sub === 'intel' && <Intel />}
          {sub === 'notifications' && <NotificationLog />}
        </div>
      </MobileView>
    );
  }

  return (
    <MobileView title="MORE">
      <div className="flex flex-col gap-2">
        {canInstall && (
          <button
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              void promptInstall();
            }}
            className="tap flex items-center gap-3 px-3 h-14 border border-primary text-primary glow-green active:bg-primary active:text-background"
          >
            <span className="text-lg leading-none">⤓</span>
            <span className="flex flex-col leading-tight">
              <span className="type-body tracking-[0.15em]">INSTALL APP</span>
              <span className="type-micro text-muted tracking-wider">
                add Phantom Node to your home screen
              </span>
            </span>
          </button>
        )}
        <Row icon="connection" label="INVESTIGATION" hint="leads & threads" onClick={() => open(setSub, 'investigation')} />
        {/* Intel and Notices existed on the desktop taskbar only — a phone had
            no way to re-read a dossier or a toast it had missed. */}
        <Row icon="dossier" label="INTEL" hint="dossiers of who you have seen" onClick={() => open(setSub, 'intel')} />
        <Row icon="bell" label="NOTICES" hint="re-read every notification" onClick={() => open(setSub, 'notifications')} />
        <Row icon="irc" label="IRC RELAY" hint="underground chat" onClick={() => open(setSub, 'irc')} />
        <Row icon="terminal" label="CONSOLE" hint="power-user shell" onClick={() => open(setSub, 'terminal')} />
        <Row icon="ledger" label="LEDGER" hint="rent, debt and credit" onClick={() => open(setSub, 'finance')} />
        <Row icon="log" label="LOG VIEWER" hint="scrub host footprints" onClick={() => open(setSub, 'logs')} />
        <Row icon="music" label="TRACKER" hint="soundtrack + collection" onClick={() => open(setSub, 'music')} />
        <Row icon="trophy" label="TROPHY CASE" hint="achievements earned" onClick={() => open(setSub, 'achievements')} />
        <div className="h-px bg-border my-1" />
        <Row
          icon="mission"
          label="MANUAL"
          hint="how the gateway works"
          onClick={() => {
            SoundEngine.uiClick();
            openManual('intro');
          }}
        />
        <Row
          icon="hardware"
          label="SETTINGS"
          hint="audio · motion · display"
          onClick={() => {
            SoundEngine.uiClick();
            openSettings();
          }}
        />
        <Row
          icon="disconnect"
          label="SYSTEM"
          hint="pause · save · load · quit"
          onClick={() => {
            SoundEngine.uiClick();
            openSystemMenu();
          }}
        />
      </div>
    </MobileView>
  );
}

function open(setSub: (s: Sub) => void, s: Sub) {
  SoundEngine.uiClick();
  setSub(s);
}

function Row({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: IconName;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="tap flex items-center gap-3 px-3 h-14 border border-border text-left text-primary active:bg-primary-ghost"
    >
      <Icon name={icon} size={20} />
      <span className="flex flex-col leading-tight">
        <span className="type-body tracking-[0.15em]">{label}</span>
        <span className="type-micro text-muted tracking-wider">{hint}</span>
      </span>
    </button>
  );
}
