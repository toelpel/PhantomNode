import { useEffect } from 'react';
import { SoundEngine } from '../../engine/SoundEngine';

/**
 * Reusable GHOST TERMINAL confirmation modal. Sharp corners, no UI kit.
 * Used to gate every destructive action (delete slot, overwrite name,
 * import collision, gateway reset). Escape cancels, Enter confirms.
 *
 * Renders nothing when `open` is false. Sits above the SettingsPanel
 * (z-24000) but below GameOver (z-25000) — GameOver renders its own copy
 * on top of the seizure overlay, so this is intentionally lower than that.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel = 'CONFIRM',
  cancelLabel = 'CANCEL',
  danger = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Style the confirm button as destructive (red). Default true. */
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onConfirm();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onConfirm, onCancel]);

  if (!open) return null;

  const handleConfirm = () => {
    SoundEngine.uiClick();
    onConfirm();
  };
  const handleCancel = () => {
    SoundEngine.uiClick();
    onCancel();
  };

  return (
    <div
      data-esc-owner
      className="fixed inset-0 z-[24000] bg-background/85 backdrop-blur-sm flex items-center justify-center font-mono"
      onClick={handleCancel}
    >
      <div className="absolute inset-0 pointer-events-none scanline" />
      <div
        className="relative border border-danger bg-surface w-[420px] max-w-[92vw]"
        role="alertdialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-border bg-background">
          <div className="type-heading text-danger tracking-[0.3em]">{title}</div>
        </div>
        {body && (
          <div className="px-4 py-4 type-body text-muted leading-relaxed tracking-wide">
            {body}
          </div>
        )}
        <div className="flex gap-px border-t border-border bg-border">
          <button
            type="button"
            onClick={handleCancel}
            className="flex-1 py-2.5 bg-surface text-muted type-micro tracking-widest hover:text-primary hover:bg-primary-ghost transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            autoFocus
            className={[
              'flex-1 py-2.5 bg-surface type-micro tracking-widest transition-colors',
              danger
                ? 'text-danger hover:bg-danger hover:text-background'
                : 'text-primary hover:bg-primary hover:text-background',
            ].join(' ')}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
