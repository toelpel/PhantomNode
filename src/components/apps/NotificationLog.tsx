import { useEffect } from 'react';
import { useUIStore, type ToastKind } from '../../store/uiStore';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { EmptyState } from '../ui/EmptyState';
import { SoundEngine } from '../../engine/SoundEngine';

/**
 * The notice log.
 *
 * Toasts are the transient surface — short on purpose so a live hack is never
 * buried under them — which made them easy to miss. Every toast is mirrored
 * into `uiStore.notifications`; this window is where you re-read them at your
 * own pace. It is deliberately NOT a second toast stack: the toast says it once
 * in the corner of your eye, this keeps the record. Ephemeral like the IRC
 * relay — cleared with the run, not written to a save slot.
 */

// Same tone vocabulary as ToastStack, so a notice reads identically wherever it
// surfaces. Kept in the shell's palette hexes to match the toast rail.
const TONE: Record<ToastKind, { rail: string; label: string }> = {
  info: { rail: 'rgb(var(--color-accent))', label: 'INFO' },
  success: { rail: 'rgb(var(--color-primary))', label: 'OK' },
  warning: { rail: 'rgb(var(--color-trace-warm))', label: '!!' },
  achievement: { rail: 'rgb(var(--color-primary))', label: '★' },
  event: { rail: '#aa88ff', label: '⌖' },
};

/** tick → HH:MM, matching the Taskbar clock (1 tick = 1 in-game minute). */
function stamp(tick: number): string {
  const total = tick * 60;
  const hh = Math.floor(total / 3600) % 24;
  const mm = Math.floor(total / 60) % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(hh)}:${pad(mm)}`;
}

export function NotificationLog() {
  const notifications = useUIStore((s) => s.notifications);
  const markSeen = useUIStore((s) => s.markNotificationsSeen);
  const dismiss = useUIStore((s) => s.dismissNotification);
  const clear = useUIStore((s) => s.clearNotifications);

  // The window only mounts while open and un-minimised (Window unmounts a
  // minimised child), so mounting IS "the log is on screen" — mark read. Runs
  // again whenever a new notice arrives while the window is up, so the badge
  // stays cleared as long as you are looking at it.
  useEffect(() => {
    markSeen();
  }, [markSeen, notifications.length]);

  // Newest first — the last thing that happened is the thing you came to read.
  const rows = [...notifications].reverse();

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <AppHeader
        title="Notices"
        meta={notifications.length > 0 ? `${notifications.length} logged` : undefined}
      >
        {notifications.length > 0 && (
          <>
            <HeaderPill tone="muted">session</HeaderPill>
            <button
              type="button"
              onClick={() => {
                SoundEngine.uiClick();
                clear();
              }}
              className="h-[20px] px-2 border border-border text-muted type-micro tracking-widest hover:text-danger hover:border-danger transition-colors"
              title="Clear the whole notice log"
            >
              CLEAR
            </button>
          </>
        )}
      </AppHeader>

      {rows.length === 0 ? (
        <EmptyState
          glyph="notices"
          title="Nothing on the wire"
          body="System notices — contracts, rivals, market shifts, the previous owner's hooks — land here as they fire. Toasts fade; this keeps the record."
        />
      ) : (
        <div className="flex-1 overflow-y-auto divide-y divide-border">
          {rows.map((n) => {
            const tone = TONE[n.kind];
            return (
              <div
                key={n.id}
                className="group flex gap-2 py-1.5 pl-0 pr-1 hover:bg-surface-raised/50"
              >
                {/* Tone rail — same 2px colour bar the toast wears. */}
                <div
                  className="w-[2px] flex-shrink-0 self-stretch"
                  style={{ background: tone.rail }}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span
                      className="type-micro tracking-[0.24em] font-bold whitespace-nowrap"
                      style={{ color: tone.rail }}
                    >
                      [{tone.label}] {n.title}
                    </span>
                    <span className="type-micro text-muted tabular-nums ml-auto pl-2 whitespace-nowrap">
                      {stamp(n.tick)}
                    </span>
                    <button
                      type="button"
                      onClick={() => dismiss(n.id)}
                      className="type-micro text-muted hover:text-danger opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Dismiss this notice"
                      aria-label="Dismiss"
                    >
                      ×
                    </button>
                  </div>
                  {n.body && (
                    <div className="text-[11px] text-muted leading-snug mt-0.5">
                      {n.body}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
