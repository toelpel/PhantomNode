import { useCallback, useEffect, useMemo, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useGameStore } from '../../store/gameStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { Persistence, type SlotMeta } from '../../engine/Persistence';
import { ConfirmDialog } from './ConfirmDialog';
import { NodeTransferPanel } from './NodeTransferPanel';
import type { GameSpeed } from '../../store/settings';
import { SaveMarkBadge } from '../ui/SaveMark';

/**
 * Global Settings panel. Rendered once in App.tsx, gated on uiStore.settingsOpen
 * so it overlays either the StartMenu or the live Desktop. GHOST TERMINAL styled,
 * 0px corners, no third-party UI kit. Every change writes straight through the
 * uiStore actions (which persist + apply to SoundEngine / reduced-motion).
 *
 * Two tabs:
 *  - PREFERENCES: display / audio / motion (persist independent of saves).
 *  - SESSIONS:    save-slot management — list / load / rename / delete / export
 *                 / import / save / save-as. Every destructive action is gated
 *                 by ConfirmDialog.
 */
export function SettingsPanel() {
  const open = useUIStore((s) => s.settingsOpen);
  const close = useUIStore((s) => s.closeSettings);
  const [tab, setTab] = useState<'prefs' | 'sessions'>('prefs');

  // Escape closes the panel — it had a CLOSE button and a click-outside, and no
  // key. A field being edited or a confirm dialog on top owns the key first.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (document.querySelector('[data-esc-owner]')) return;
      e.preventDefault();
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  if (!open) return null;

  const handleClose = () => {
    SoundEngine.uiClick();
    close();
  };

  return (
    <div
      className="fixed inset-0 z-[23000] bg-background/85 backdrop-blur-sm flex items-center justify-center font-mono"
      onClick={handleClose}
    >
      <div className="absolute inset-0 pointer-events-none scanline" />
      <div
        className="relative border border-primary-dim bg-surface w-[560px] max-w-[92vw]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Title bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-background">
          <div className="type-heading text-primary tracking-[0.3em]">SETTINGS</div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close settings"
            className="px-2 py-0.5 border border-border text-muted hover:border-danger hover:text-danger type-micro tracking-widest"
          >
            CLOSE ✕
          </button>
        </div>

        {/* Tab rail */}
        <div className="flex gap-px border-b border-border bg-border">
          <TabButton label="PREFERENCES" active={tab === 'prefs'} onClick={() => setTab('prefs')} />
          <TabButton label="SESSIONS" active={tab === 'sessions'} onClick={() => setTab('sessions')} />
        </div>

        {tab === 'prefs' ? <PreferencesTab /> : <SessionsTab />}
      </div>
    </div>
  );
}

function TabButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        SoundEngine.uiClick();
        onClick();
      }}
      className={[
        'flex-1 py-2.5 type-micro tracking-[0.25em] transition-colors',
        active
          ? 'bg-primary-ghost text-primary'
          : 'bg-surface text-muted hover:text-primary',
      ].join(' ')}
    >
      {label}
    </button>
  );
}

// ── PREFERENCES ────────────────────────────────────────────────────────────────

function PreferencesTab() {
  const crtEnabled = useUIStore((s) => s.crtEnabled);
  const reducedMotion = useUIStore((s) => s.reducedMotion);
  const masterVolume = useUIStore((s) => s.masterVolume);
  const muted = useUIStore((s) => s.muted);
  const defaultSpeed = useUIStore((s) => s.defaultSpeed);

  const hapticsEnabled = useUIStore((s) => s.hapticsEnabled);
  const screenEffects = useUIStore((s) => s.screenEffects);
  const coldApproach = useUIStore((s) => s.coldApproach);
  const setColdApproach = useUIStore((s) => s.setColdApproach);

  const toggleCrt = useUIStore((s) => s.toggleCrt);
  const setReducedMotion = useUIStore((s) => s.setReducedMotion);
  const setMasterVolume = useUIStore((s) => s.setMasterVolume);
  const setMuted = useUIStore((s) => s.setMuted);
  const setDefaultSpeed = useUIStore((s) => s.setDefaultSpeed);
  const setHapticsEnabled = useUIStore((s) => s.setHapticsEnabled);
  const setScreenEffects = useUIStore((s) => s.setScreenEffects);

  return (
    <>
      <div className="p-4 space-y-px bg-border">
        {/* CRT scanline */}
        <Row label="CRT SCANLINE" hint="scanline + flicker overlay">
          <Toggle
            on={crtEnabled}
            onChange={() => {
              SoundEngine.uiClick();
              toggleCrt();
            }}
          />
        </Row>

        {/* Reduced motion */}
        <Row label="REDUCED MOTION" hint="skip glitch / draw / dissolve / jitter">
          <Toggle
            on={reducedMotion}
            onChange={() => {
              SoundEngine.uiClick();
              setReducedMotion(!reducedMotion);
            }}
          />
        </Row>

        {/* Screen effects. Its own axis on purpose: somebody who is fine with
            motion but does not want the tube wobbling should not have to
            switch off every animation in the game to say so. Off costs the
            picture and never the text or the consequence. */}
        <Row label="SCREEN EFFECTS" hint="shell easter-egg cues · text always answers">
          <Toggle
            on={screenEffects}
            onChange={() => {
              SoundEngine.uiClick();
              setScreenEffects(!screenEffects);
            }}
          />
        </Row>

        {/* The expert path. Off by default: it adds a whole extra way to work
            a target, and switching that on for somebody who never asked for it
            is a surprise, not a feature. Nothing about the default game
            changes when it is on — it puts one more button on the target
            panel. */}
        <Row
          label="COLD APPROACH"
          hint="expert path · enumerate a captured image by hand, no trace"
        >
          <Toggle
            on={coldApproach}
            onChange={() => {
              SoundEngine.uiClick();
              setColdApproach(!coldApproach);
            }}
          />
        </Row>

        {/* Haptics */}
        <Row label="HAPTICS" hint="vibration on key beats · touch devices">
          <Toggle
            on={hapticsEnabled}
            onChange={() => {
              SoundEngine.uiClick();
              setHapticsEnabled(!hapticsEnabled);
            }}
          />
        </Row>

        {/* Master volume + mute */}
        <div className="bg-surface px-4 py-3">
          <div className="flex items-center justify-between mb-2">
            <div>
              <div className="type-body text-primary tracking-[0.2em]">MASTER VOLUME</div>
              <div className="type-micro text-muted tracking-widest">
                {muted ? 'muted' : `${Math.round(masterVolume * 100)}%`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                if (!next) SoundEngine.uiClick();
              }}
              className={[
                'px-3 py-1 border type-micro tracking-widest',
                muted
                  ? 'border-danger text-danger'
                  : 'border-border text-muted hover:text-primary hover:border-primary-dim',
              ].join(' ')}
            >
              {muted ? 'MUTED' : 'MUTE'}
            </button>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(masterVolume * 100)}
            disabled={muted}
            onChange={(e) => setMasterVolume(Number(e.target.value) / 100)}
            onMouseUp={() => {
              if (!muted) SoundEngine.uiClick();
            }}
            className="w-full accent-primary disabled:opacity-40"
            aria-label="Master volume"
          />
        </div>

        {/* Default speed */}
        <div className="bg-surface px-4 py-3">
          <div className="mb-2">
            <div className="type-body text-primary tracking-[0.2em]">DEFAULT SPEED</div>
            <div className="type-micro text-muted tracking-widest">
              starting clock speed for new sessions
            </div>
          </div>
          <div className="flex gap-px border border-border bg-border">
            {([1, 2, 4] as GameSpeed[]).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => {
                  SoundEngine.uiClick();
                  setDefaultSpeed(sp);
                }}
                className={[
                  'flex-1 py-2 type-data tracking-widest transition-colors',
                  defaultSpeed === sp
                    ? 'bg-primary text-background'
                    : 'bg-surface text-muted hover:text-primary',
                ].join(' ')}
              >
                {sp}×
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="px-4 py-2 border-t border-border bg-background text-muted type-micro tracking-widest">
        // preferences persist across sessions · independent of save slots
      </div>
    </>
  );
}

// ── SESSIONS ─────────────────────────────────────────────────────────────────

const FACTION_STYLE: Record<string, { label: string; className: string }> = {
  helix: { label: 'HELIX', className: 'text-helix border-helix' },
  vance: { label: 'VANCE', className: 'text-vance border-vance' },
  independent: { label: 'INDEPENDENT', className: 'text-primary border-primary-dim' },
  neutral: { label: 'UNALIGNED', className: 'text-muted border-border' },
};

type ConfirmState = {
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
} | null;

function fmtDate(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function SessionsTab() {
  // Bump to force a re-read of the manifest after any mutation.
  const [nonce, setNonce] = useState(0);
  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  const slots = useMemo<SlotMeta[]>(
    () => Persistence.listSlots(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nonce],
  );
  const activeId = useMemo(
    () => Persistence.getActiveSlotId(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nonce],
  );

  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [importText, setImportText] = useState('');
  const [status, setStatus] = useState<string>('');

  const flash = (msg: string) => {
    setStatus(msg);
    window.setTimeout(() => setStatus(''), 2400);
  };

  // ── active-session save ──────────────────────────────────────────────────
  const handleSave = () => {
    SoundEngine.uiClick();
    const ok = Persistence.save();
    refresh();
    flash(ok ? 'session saved' : 'save failed');
  };

  const handleSaveAs = () => {
    SoundEngine.uiClick();
    const name = (window.prompt('Save as — session name:', '') || '').trim();
    if (!name) return;
    const collision = slots.some((s) => s.name === name);
    const doSave = () => {
      Persistence.saveAs(name);
      refresh();
      flash(`saved as "${name}"`);
      setConfirm(null);
    };
    if (collision) {
      setConfirm({
        title: 'DUPLICATE NAME',
        body: (
          <>
            A session named <span className="text-primary">"{name}"</span> already
            exists. Save As always creates a NEW slot — you will end up with two.
            Continue?
          </>
        ),
        confirmLabel: 'CREATE ANYWAY',
        onConfirm: doSave,
      });
    } else {
      doSave();
    }
  };

  // ── per-slot actions ───────────────────────────────────────────────────────
  const handleLoad = (id: string) => {
    SoundEngine.uiClick();
    if (Persistence.load(id)) {
      // Loading mid-menu must also drop us into play. setAppScreen is a store
      // action we're allowed to call; it's a no-op if we're already playing.
      useGameStore.getState().setAppScreen('playing');
      useUIStore.getState().closeSettings();
    } else {
      flash('load failed');
    }
  };

  const beginRename = (slot: SlotMeta) => {
    SoundEngine.uiClick();
    setRenamingId(slot.id);
    setRenameText(slot.name);
  };
  const commitRename = () => {
    const name = renameText.trim();
    if (renamingId && name) {
      Persistence.renameSlot(renamingId, name);
      refresh();
      flash('renamed');
    }
    setRenamingId(null);
    setRenameText('');
  };

  const handleDelete = (slot: SlotMeta) => {
    SoundEngine.uiClick();
    setConfirm({
      title: 'DELETE SESSION',
      body: (
        <>
          Permanently wipe <span className="text-primary">"{slot.name}"</span>{' '}
          (DAY {slot.dayCount} · ¢{slot.credits.toLocaleString()})? This cannot be
          undone.
        </>
      ),
      confirmLabel: 'DELETE',
      onConfirm: () => {
        Persistence.deleteSlot(slot.id);
        refresh();
        flash('session deleted');
        setConfirm(null);
      },
    });
  };

  const handleExport = async (slot: SlotMeta) => {
    SoundEngine.uiClick();
    const str = Persistence.exportSlot(slot.id);
    if (!str) {
      flash('nothing to export');
      return;
    }
    // Try clipboard first (best UX); always also offer a file download.
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(str);
        copied = true;
      }
    } catch {
      /* clipboard blocked — fall through to download */
    }
    try {
      const blob = new Blob([str], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safe = slot.name.replace(/[^\w.-]+/g, '_') || 'session';
      a.href = url;
      a.download = `phantomnode-${safe}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      /* download blocked in this env — clipboard may still have it */
    }
    flash(copied ? 'exported (copied + downloaded)' : 'exported (downloaded)');
  };

  // ── import ─────────────────────────────────────────────────────────────────
  const doImport = (str: string) => {
    const id = Persistence.importSlot(str);
    if (id) {
      setImportText('');
      refresh();
      flash('session imported');
    } else {
      flash('import failed — invalid data');
    }
    setConfirm(null);
  };

  const handleImport = () => {
    SoundEngine.uiClick();
    const str = importText.trim();
    if (!str) {
      flash('paste an exported session first');
      return;
    }
    // Peek at the incoming name to warn on collision (import always creates a
    // fresh id, so it never overwrites — but a same-named twin is confusing).
    let collidesName: string | null = null;
    try {
      const parsed = JSON.parse(str) as { name?: string };
      if (parsed?.name && slots.some((s) => s.name === parsed.name)) {
        collidesName = parsed.name;
      }
    } catch {
      /* let importSlot report the parse failure below */
    }
    if (collidesName) {
      setConfirm({
        title: 'DUPLICATE NAME',
        body: (
          <>
            A session named <span className="text-primary">"{collidesName}"</span>{' '}
            already exists. Import creates a NEW slot regardless. Continue?
          </>
        ),
        confirmLabel: 'IMPORT ANYWAY',
        onConfirm: () => doImport(str),
      });
    } else {
      doImport(str);
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setImportText(text);
      flash('file loaded — review, then IMPORT');
    };
    reader.readAsText(file);
  };

  return (
    <>
      <div className="max-h-[62vh] overflow-y-auto">
        {/* Active-session controls */}
        <div className="p-4 bg-surface border-b border-border">
          <div className="type-micro text-primary-dim tracking-[0.3em] mb-2">
            // ACTIVE SESSION
          </div>
          <div className="flex gap-px border border-border bg-border">
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 py-2 bg-surface text-primary type-micro tracking-widest hover:bg-primary hover:text-background transition-colors"
            >
              SAVE
            </button>
            <button
              type="button"
              onClick={handleSaveAs}
              className="flex-1 py-2 bg-surface text-primary type-micro tracking-widest hover:bg-primary hover:text-background transition-colors"
            >
              SAVE AS…
            </button>
          </div>
        </div>

        {/* Slot list */}
        <div className="p-4">
          <div className="type-micro text-primary-dim tracking-[0.3em] mb-2">
            // SAVED SESSIONS · {slots.length}
          </div>
          {slots.length === 0 ? (
            <div className="border border-border bg-surface px-4 py-6 text-center text-muted type-micro tracking-widest">
              No saved sessions on disk.
            </div>
          ) : (
            <div className="flex flex-col gap-px border border-border bg-border">
              {slots.map((slot) => {
                const fac = FACTION_STYLE[slot.faction] ?? FACTION_STYLE.neutral;
                const isActive = slot.id === activeId;
                const isRenaming = renamingId === slot.id;
                return (
                  <div key={slot.id} className="bg-surface px-3 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <input
                            autoFocus
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename();
                              if (e.key === 'Escape') {
                                setRenamingId(null);
                                setRenameText('');
                              }
                            }}
                            onBlur={commitRename}
                            className="w-full bg-background border border-primary-dim px-2 py-1 type-data text-primary outline-hidden"
                            aria-label="Rename session"
                          />
                        ) : (
                          <div className="type-data text-primary truncate flex items-center gap-2">
                            {slot.name}
                            {isActive && (
                              <span className="text-primary-dim type-micro tracking-widest">
                                ● ACTIVE
                              </span>
                            )}
                          </div>
                        )}
                        <div className="type-micro text-muted tracking-wide mt-0.5">
                          DAY {slot.dayCount} · ¢{slot.credits.toLocaleString()} · RTG{' '}
                          {slot.rating} · {fmtDate(slot.updatedAt)}
                          <SaveMarkBadge mark={slot.mark} prefix=" · " />
                        </div>
                      </div>
                      <span
                        className={`shrink-0 border px-2 py-0.5 type-micro tracking-widest ${fac.className}`}
                      >
                        {fac.label}
                      </span>
                    </div>
                    <div className="flex gap-px border border-border bg-border mt-2">
                      <SlotAction label="LOAD" onClick={() => handleLoad(slot.id)} />
                      <SlotAction label="RENAME" onClick={() => beginRename(slot)} />
                      <SlotAction label="EXPORT" onClick={() => handleExport(slot)} />
                      <SlotAction
                        label="DELETE"
                        danger
                        onClick={() => handleDelete(slot)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Import */}
        <div className="p-4 border-t border-border bg-surface">
          <div className="flex items-center justify-between mb-2">
            <div className="type-micro text-primary-dim tracking-[0.3em]">
              // IMPORT SESSION
            </div>
            <label className="px-2 py-0.5 border border-border text-muted hover:text-primary hover:border-primary-dim type-micro tracking-widest cursor-pointer">
              LOAD FILE…
              <input
                type="file"
                accept="application/json,.json,text/plain"
                onChange={handleImportFile}
                className="hidden"
              />
            </label>
          </div>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Paste an exported session string here…"
            rows={3}
            className="w-full bg-background border border-border px-2 py-2 type-micro text-primary placeholder:text-muted outline-hidden focus:border-primary-dim resize-none"
          />
          <button
            type="button"
            onClick={handleImport}
            disabled={!importText.trim()}
            className="mt-2 w-full py-2 border border-primary text-primary type-micro tracking-widest hover:bg-primary hover:text-background transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-primary"
          >
            IMPORT AS NEW SLOT
          </button>
        </div>

        {/* Cloud sync — renders only when VITE_CLOUD_SYNC_URL is configured. */}
        <NodeTransferPanel
          variant="desktop"
          onPulled={() => {
            refresh();
            useUIStore.getState().closeSettings();
          }}
        />
      </div>

      <div className="px-4 py-2 border-t border-border bg-background text-muted type-micro tracking-widest min-h-[1.75rem] flex items-center">
        {status ? (
          <span className="text-primary">// {status}</span>
        ) : (
          <span>// save slots are independent of preferences</span>
        )}
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ''}
        body={confirm?.body}
        confirmLabel={confirm?.confirmLabel}
        onConfirm={() => confirm?.onConfirm()}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}

function SlotAction({
  label,
  danger = false,
  onClick,
}: {
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'flex-1 py-1.5 bg-surface type-micro tracking-widest transition-colors',
        danger
          ? 'text-muted hover:bg-danger hover:text-background'
          : 'text-muted hover:bg-primary hover:text-background',
      ].join(' ')}
    >
      {label}
    </button>
  );
}

// ── shared prefs helpers ─────────────────────────────────────────────────────

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between bg-surface px-4 py-3">
      <div>
        <div className="type-body text-primary tracking-[0.2em]">{label}</div>
        {hint && (
          <div className="type-micro text-muted tracking-widest">{hint}</div>
        )}
      </div>
      {children}
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onChange}
      className={[
        'w-16 py-1.5 border type-micro tracking-widest text-center transition-colors',
        on
          ? 'border-primary text-primary bg-primary-ghost'
          : 'border-border text-muted hover:border-primary-dim',
      ].join(' ')}
    >
      {on ? 'ON' : 'OFF'}
    </button>
  );
}
