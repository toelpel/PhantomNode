import { useMemo, useState } from 'react';
import { Wordmark } from '../ui/Wordmark';
import { DesktopSubstrate } from './DesktopSubstrate';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { Graveyard } from '../ui/Graveyard';
import { Persistence, type SlotMeta } from '../../engine/Persistence';
import { SoundEngine } from '../../engine/SoundEngine';
import { getDefaultSpeed } from '../../store/settings';
import { SaveMarkBadge } from '../ui/SaveMark';

/**
 * Gateway power-on screen. Rendered when `appScreen === 'menu'`. All session
 * loading is menu-driven from here (App no longer auto-loads on mount).
 *
 * Actions:
 *  - CONTINUE       load the active slot, enter 'playing'
 *  - LOAD SESSION   pick from listSlots(), load it, enter 'playing'
 *  - NEW IDENTITY   hardReset + createSlot (fresh save), enter 'playing'
 *  - SETTINGS       stub for the Settings slice (disabled for now)
 */
export function StartMenu() {
  const setAppScreen = useGameStore((s) => s.setAppScreen);
  const hardReset = useGameStore((s) => s.hardReset);
  const openSettings = useUIStore((s) => s.openSettings);
  const openManual = useUIStore((s) => s.openManual);
  const crtEnabled = useUIStore((s) => s.crtEnabled);
  const [showLoad, setShowLoad] = useState(false);

  // Slot metadata is cheap (manifest read, never a blob parse). Recompute
  // whenever we open the load list so a freshly-created slot appears.
  const [slotsNonce, setSlotsNonce] = useState(0);
  const [showGraves, setShowGraves] = useState(false);
  const graveyard = useMemo(
    () => Persistence.listGraveyard(),
    // Deliberately re-read when the roster is opened (and alongside the slot
    // list, since a seizure writes both) — same pattern as `slots` below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slotsNonce, showGraves],
  );
  const slots = useMemo<SlotMeta[]>(
    () => Persistence.listSlots(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slotsNonce, showLoad],
  );
  const hasSave = slots.length > 0 && Persistence.getActiveSlotId() !== null;

  const enterPlaying = () => {
    SoundEngine.uiClick();
    setAppScreen('playing');
  };

  const handleContinue = () => {
    if (!hasSave) return;
    if (Persistence.load()) enterPlaying();
  };

  const handleLoadSlot = (id: string) => {
    if (Persistence.load(id)) enterPlaying();
  };

  const handleNewIdentity = () => {
    SoundEngine.uiClick();
    const suggested = `AGENT-${String(slots.length + 1).padStart(3, '0')}`;
    const name = (window.prompt('New identity handle:', suggested) || suggested).trim();
    // Fresh in-memory game state, then persist it as a brand-new slot.
    hardReset();
    // Honor the player's preferred starting pace (hardReset resets speed to 1).
    useGameStore.getState().setSpeed(getDefaultSpeed());
    Persistence.createSlot(name || suggested);
    setSlotsNonce((n) => n + 1);
    setAppScreen('playing');
  };

  return (
    <div className="fixed inset-0 z-[19000] bg-background flex items-center justify-center font-mono overflow-hidden">
      {/* The menu used to be a wordmark floating on flat black. It now sits on
          the same substrate the desktop uses, so powering on reads as the same
          machine you are about to work inside. */}
      <DesktopSubstrate crt={crtEnabled} />
      {crtEnabled && (
        <>
          <div className="crt-bleed" />
          <div className="crt-glass" />
          <div className="scanline" />
        </>
      )}

      <div className="relative w-[560px] max-w-[92vw] p-8">
        <div className="flex flex-col items-center mb-2">
          <Wordmark height={72} />
        </div>
        <div className="text-center text-muted type-micro tracking-[0.35em] mb-8">
          GATEWAY OS · v2.0.26 · POWER ON
        </div>

        <div className="flex flex-col gap-px border border-border-hot bg-border elev-raised">
          <MenuButton
            label="CONTINUE"
            hint={hasSave ? 'resume active session' : 'no session on disk'}
            disabled={!hasSave}
            onClick={handleContinue}
          />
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
            <div className="bg-background border-t border-border">
              {slots.length === 0 ? (
                <div className="px-4 py-3 text-muted type-micro">
                  No saved sessions.
                </div>
              ) : (
                slots.map((s) => <SlotRow key={s.id} slot={s} onLoad={handleLoadSlot} />)
              )}
            </div>
          )}
          <MenuButton
            label="NEW IDENTITY"
            hint="wipe & re-roll gateway"
            onClick={handleNewIdentity}
          />
          {/* The dead, beside the living. This is the moment a player is already
              choosing between lives, so it is where a previous one having meant
              something belongs. The roster lives outside the save slots, so
              NEW IDENTITY above cannot take it. */}
          <MenuButton
            label="GRAVEYARD"
            hint={
              graveyard.length === 0
                ? 'no identities burned yet'
                : `${graveyard.length} burned`
            }
            active={showGraves}
            onClick={() => {
              SoundEngine.uiClick();
              setShowGraves((v) => !v);
            }}
          />
          {showGraves && (
            <div className="bg-background border-t border-border max-h-[240px] overflow-y-auto p-2">
              <Graveyard entries={graveyard} compactEmpty />
            </div>
          )}
          <MenuButton
            label="MANUAL"
            hint="how the gateway works"
            onClick={() => {
              SoundEngine.uiClick();
              openManual('intro');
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
        </div>

        <div className="mt-8 border border-border bg-surface p-4 text-muted type-micro leading-relaxed elev-flat">
          <div className="text-primary-dim tracking-[0.3em] mb-2">// ABOUT</div>
          You woke on a stolen off-shore gateway. The previous owner left a
          signature — and something still listening on the wire. Take contracts,
          route your bounce, break in, scrub the logs, and cash out before the
          trace lands. The node remembers.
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
        'group flex items-center justify-between px-4 py-3 min-h-[52px] bg-surface text-left transition-colors',
        disabled
          ? 'text-muted cursor-not-allowed opacity-50'
          : 'text-primary hover:bg-primary hover:text-background active:bg-primary active:text-background',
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
      className="w-full flex items-center justify-between px-4 py-3 min-h-[48px] text-left border-b border-border last:border-b-0 hover:bg-primary-ghost active:bg-primary-ghost transition-colors"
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
