import { useMemo, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { useUIStore } from '../../store/uiStore';
import { useMobileStore } from '../../store/mobileStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { Persistence, type SlotMeta } from '../../engine/Persistence';
import { NodeTransferPanel } from '../os/NodeTransferPanel';
import { SaveMarkBadge } from '../ui/SaveMark';

const SPEEDS = [1, 2, 4] as const;

/**
 * The mobile pause / system menu — the touch equivalent of the desktop Esc
 * menu. Opened from the status-bar ☰ button. Pauses the clock while open (like
 * the desktop PauseMenu) and offers speed control, save, settings, and quit.
 * Save-slot management is layered on in slice 5 (#26); this is the always-there
 * spine.
 */
export function MobileSystemMenu() {
  const open = useMobileStore((s) => s.systemMenuOpen);
  const close = useMobileStore((s) => s.closeSystemMenu);

  const speed = useGameStore((s) => s.clock.speed);
  const paused = useGameStore((s) => s.clock.paused);
  const togglePause = useGameStore((s) => s.togglePause);
  const setSpeed = useGameStore((s) => s.setSpeed);
  const setAppScreen = useGameStore((s) => s.setAppScreen);
  const openSettings = useUIStore((s) => s.openSettings);
  const pushToast = useUIStore((s) => s.pushToast);

  const [showLoad, setShowLoad] = useState(false);
  // Recompute the slot list whenever the load panel opens so a fresh save shows.
  const slots = useMemo<SlotMeta[]>(
    () => (showLoad ? Persistence.listSlots() : []),
    [showLoad],
  );

  if (!open) return null;

  const loadSlot = (id: string) => {
    if (Persistence.load(id)) {
      SoundEngine.uiClick();
      close();
    }
  };

  const doSave = () => {
    SoundEngine.uiClick();
    const ok = Persistence.save();
    pushToast({
      kind: ok ? 'success' : 'warning',
      title: ok ? 'STATE SAVED' : 'SAVE FAILED',
      ttl: 2500,
    });
  };

  const doQuit = () => {
    SoundEngine.uiClick();
    useGameStore.setState({ windows: [], activeApp: null });
    useNetworkStore.getState().resetSession();
    close();
    setAppScreen('menu');
  };

  return (
    <div
      className="fixed inset-0 z-[24000] bg-background/80 backdrop-blur-sm flex flex-col justify-end font-mono"
      onClick={close}
    >
      <div
        className="bg-surface border-t border-border p-4 fade-in"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border pb-2 mb-3">
          <span className="text-primary tracking-[0.25em] type-data">SYSTEM</span>
          <button
            type="button"
            aria-label="Close menu"
            onClick={close}
            className="tap w-8 h-8 flex items-center justify-center text-muted active:text-primary text-lg leading-none"
          >
            ✕
          </button>
        </div>

        {/* Clock control — mobile has no taskbar, so speed lives here. */}
        <div className="flex items-center gap-2 mb-3">
          <button
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              togglePause();
            }}
            className={[
              'tap flex-1 h-11 border tracking-widest text-xs active:bg-primary-ghost',
              paused
                ? 'border-warn text-warn'
                : 'border-border text-muted',
            ].join(' ')}
          >
            {paused ? '▶ RESUME' : '|| PAUSE'}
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
                'tap w-12 h-11 border tracking-widest text-xs active:bg-primary-ghost',
                speed === s && !paused
                  ? 'border-primary text-primary glow-green'
                  : 'border-border text-muted',
              ].join(' ')}
            >
              {s}×
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          <MenuRow label="SAVE STATE" hint="write to active slot" onClick={doSave} />
          <MenuRow
            label="LOAD SESSION"
            hint={showLoad ? 'pick a slot' : 'restore a saved slot'}
            onClick={() => {
              SoundEngine.uiClick();
              setShowLoad((v) => !v);
            }}
          />
          {showLoad && (
            <div className="border border-border max-h-[40vh] overflow-y-auto">
              {slots.length === 0 ? (
                <div className="px-3 py-3 text-muted type-micro">
                  No saved sessions.
                </div>
              ) : (
                slots.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => loadSlot(s.id)}
                    className="tap w-full flex items-center justify-between px-3 h-14 border-b border-border last:border-b-0 text-left active:bg-primary-ghost"
                  >
                    <span className="min-w-0">
                      <span className="type-data text-primary truncate block">
                        {s.name}
                      </span>
                      <span className="type-micro text-muted tracking-wide">
                        DAY {s.dayCount} · ¢{s.credits.toLocaleString()} · RTG {s.rating}
                        <SaveMarkBadge mark={s.mark} prefix=" · " />
                      </span>
                    </span>
                    <span className="type-micro text-accent tracking-widest ml-2 shrink-0">
                      LOAD ›
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
          {/* Cloud sync — renders only when VITE_CLOUD_SYNC_URL is configured. */}
          <NodeTransferPanel variant="mobile" onPulled={close} />
          <MenuRow
            label="SETTINGS"
            hint="audio · motion · display"
            onClick={() => {
              SoundEngine.uiClick();
              openSettings();
              close();
            }}
          />
          <MenuRow label="QUIT TO GATEWAY" hint="power down to menu" danger onClick={doQuit} />
        </div>
      </div>
    </div>
  );
}

function MenuRow({
  label,
  hint,
  danger = false,
  onClick,
}: {
  label: string;
  hint?: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'tap flex items-center justify-between px-3 h-12 border text-left active:bg-primary-ghost',
        danger
          ? 'border-border text-danger active:border-danger'
          : 'border-border text-primary',
      ].join(' ')}
    >
      <span className="type-body tracking-[0.2em] text-xs">{label}</span>
      {hint && <span className="type-micro text-muted tracking-wider">{hint}</span>}
    </button>
  );
}
