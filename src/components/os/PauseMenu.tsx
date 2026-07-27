import { useMemo, useState } from 'react';
import { Wordmark } from '../ui/Wordmark';
import { useUIStore } from '../../store/uiStore';
import { Persistence, type SlotMeta } from '../../engine/Persistence';
import { SoundEngine } from '../../engine/SoundEngine';
import { SaveMarkBadge } from '../ui/SaveMark';

/**
 * In-game pause menu (GS-Slice 3, issue #17). Rendered as a full-screen
 * overlay above all windows while the game is paused. All state that outlives
 * this component (Esc handling, prior pause state, open flag) lives in
 * Desktop.tsx — this component is a pure presenter driven by callbacks.
 *
 * Actions:
 *  - RESUME        close + restore prior run/pause state (via onResume)
 *  - SAVE          Persistence.save() to the active slot + toast
 *  - LOAD SESSION  list slots, load a chosen one, resume play (via onLoad)
 *  - SETTINGS      open the global SettingsPanel
 *  - QUIT TO MENU  save + tear down in-game state (via onQuit)
 */
export function PauseMenu({
  onResume,
  onLoad,
  onQuit,
}: {
  onResume: () => void;
  onLoad: (slotId: string) => void;
  onQuit: () => void;
}) {
  const openSettings = useUIStore((s) => s.openSettings);
  const openManual = useUIStore((s) => s.openManual);
  const pushToast = useUIStore((s) => s.pushToast);
  const [showLoad, setShowLoad] = useState(false);

  // Slot metadata is a cheap manifest read (never a blob parse). Recompute
  // whenever the load list is opened so a fresh save shows current numbers.
  const [slotsNonce, setSlotsNonce] = useState(0);
  const slots = useMemo<SlotMeta[]>(
    () => Persistence.listSlots(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slotsNonce, showLoad],
  );

  const handleSave = () => {
    SoundEngine.uiClick();
    const ok = Persistence.save();
    pushToast(
      ok
        ? { kind: 'success', title: 'SESSION SAVED', body: 'Written to active slot.' }
        : { kind: 'warning', title: 'SAVE FAILED', body: 'Could not write to disk.' },
    );
    // Reflect fresh numbers if the load list is (or becomes) open.
    setSlotsNonce((n) => n + 1);
  };

  const handleQuit = () => {
    SoundEngine.uiClick();
    // Persist current progress before tearing down; ignore failure so a
    // corrupt/full disk still lets the player back out to the menu.
    Persistence.save();
    onQuit();
  };

  return (
    <div className="fixed inset-0 z-[20000] flex items-center justify-center font-mono">
      {/* Dimmed, blurred backdrop over the desktop + windows. */}
      <div className="absolute inset-0 bg-background/85 backdrop-blur-sm" />

      <div className="relative w-[560px] max-w-[92vw] p-8">
        <div className="flex flex-col items-center mb-2">
          <Wordmark height={56} />
        </div>
        <div className="text-center text-muted type-micro tracking-[0.35em] mb-8">
          SESSION PAUSED · GATEWAY HELD
        </div>

        <div className="flex flex-col gap-px border border-border bg-border">
          <MenuButton
            label="RESUME"
            hint="return to gateway"
            onClick={() => {
              SoundEngine.uiClick();
              onResume();
            }}
          />
          <MenuButton label="SAVE" hint="write active slot" onClick={handleSave} />
          <MenuButton
            label="LOAD SESSION"
            hint={`${slots.length} saved`}
            disabled={slots.length === 0}
            active={showLoad}
            onClick={() => {
              SoundEngine.uiClick();
              setShowLoad((v) => !v);
            }}
          />
          {showLoad && (
            <div className="bg-background border-t border-border max-h-[220px] overflow-auto">
              {slots.length === 0 ? (
                <div className="px-4 py-3 text-muted type-micro">
                  No saved sessions.
                </div>
              ) : (
                slots.map((s) => (
                  <SlotRow
                    key={s.id}
                    slot={s}
                    onLoad={(id) => {
                      SoundEngine.uiClick();
                      onLoad(id);
                    }}
                  />
                ))
              )}
            </div>
          )}
          <MenuButton
            label="MANUAL"
            hint="how the gateway works"
            onClick={() => {
              SoundEngine.uiClick();
              openManual();
            }}
          />
          <MenuButton
            label="SETTINGS"
            hint="audio · motion · display"
            onClick={() => {
              SoundEngine.uiClick();
              openSettings();
            }}
          />
          <MenuButton
            label="QUIT TO MENU"
            hint="save & power down"
            onClick={handleQuit}
          />
        </div>
      </div>
    </div>
  );
}

function MenuButton({
  label,
  hint,
  disabled = false,
  active = false,
  onClick,
}: {
  label: string;
  hint?: string;
  disabled?: boolean;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={[
        'group flex items-center justify-between px-4 py-3 bg-surface text-left transition-colors',
        disabled
          ? 'text-muted cursor-not-allowed opacity-50'
          : 'text-primary hover:bg-primary hover:text-background',
        active && !disabled ? 'bg-primary-ghost' : '',
      ].join(' ')}
    >
      <span className="type-body tracking-[0.25em]">{label}</span>
      {hint && (
        <span className="type-micro tracking-widest opacity-70 group-hover:opacity-100">
          {hint}
        </span>
      )}
    </button>
  );
}

const FACTION_STYLE: Record<string, { label: string; className: string }> = {
  helix: { label: 'HELIX', className: 'text-helix border-helix' },
  vance: { label: 'VANCE', className: 'text-vance border-vance' },
  independent: { label: 'INDEPENDENT', className: 'text-primary border-primary-dim' },
  neutral: { label: 'UNALIGNED', className: 'text-muted border-border' },
};

function SlotRow({
  slot,
  onLoad,
}: {
  slot: SlotMeta;
  onLoad: (id: string) => void;
}) {
  const fac = FACTION_STYLE[slot.faction] ?? FACTION_STYLE.neutral;
  return (
    <button
      type="button"
      onClick={() => onLoad(slot.id)}
      className="w-full flex items-center justify-between px-4 py-2.5 text-left border-b border-border last:border-b-0 hover:bg-primary-ghost transition-colors"
    >
      <div className="min-w-0">
        <div className="type-data text-primary truncate">{slot.name}</div>
        <div className="type-micro text-muted tracking-wide">
          DAY {slot.dayCount} · ¢{slot.credits.toLocaleString()} · RTG {slot.rating}
          <SaveMarkBadge mark={slot.mark} prefix=" · " />
        </div>
      </div>
      <span
        className={`ml-3 shrink-0 border px-2 py-0.5 type-micro tracking-widest ${fac.className}`}
      >
        {fac.label}
      </span>
    </button>
  );
}
