import { AnimatePresence, motion } from 'framer-motion';
import { useUIStore, type ToastKind } from '../../store/uiStore';

// Colours are pulled onto the current palette tokens — these were still on the
// pre-GHOST-TERMINAL hexes (#00ff88 / #1e2430), so toasts sat a half-step off
// every other green in the shell.
const TONE: Record<
  ToastKind,
  { border: string; text: string; glow: string; label: string }
> = {
  info: { border: 'rgb(var(--color-border-hot))', text: 'rgb(var(--color-accent))', glow: '', label: 'INFO' },
  success: { border: 'rgb(var(--color-primary))', text: 'rgb(var(--color-primary))', glow: 'glow-green', label: 'OK' },
  warning: { border: 'rgb(var(--color-trace-warm))', text: 'rgb(var(--color-trace-warm))', glow: 'glow-orange', label: '!!' },
  achievement: {
    border: 'rgb(var(--color-primary))',
    text: 'rgb(var(--color-primary))',
    glow: 'glow-green',
    label: '★',
  },
  event: { border: 'rgb(var(--color-darknet))', text: '#aa88ff', glow: 'glow-purple', label: '⌖' },
};

export function ToastStack() {
  const toasts = useUIStore((s) => s.toasts);
  const removeToast = useUIStore((s) => s.removeToast);

  return (
    /* top-[140px] clears the TraceHUD strip (see os/layout.ts) so a toast
       never lands on top of the trace readout during a live hack. */
    <div
      className="toast-stack fixed top-[140px] right-3 z-[13000] flex flex-col gap-2 font-mono pointer-events-none"
      style={{ width: 320 }}
    >
      <AnimatePresence>
        {toasts.map((t) => {
          const tone = TONE[t.kind];
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, x: 24, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.25 }}
              className="border bg-surface backdrop-blur-sm cursor-pointer pointer-events-auto elev-pop"
              style={{ borderColor: tone.border }}
              onClick={() => removeToast(t.id)}
            >
              {/* Tone rail — a 2px colour bar reads faster than a border and
                  keeps the label row from having to shout. */}
              <div
                className="h-[2px] w-full"
                style={{ background: tone.text }}
                aria-hidden
              />
              <div className="flex items-center justify-between px-2.5 pt-2 pb-0.5">
                <span
                  className="type-micro tracking-[0.28em] font-bold"
                  style={{ color: tone.text }}
                >
                  [{tone.label}] {t.title}
                </span>
                <span className="type-micro text-muted hover:text-danger">×</span>
              </div>
              {t.body && (
                <div className="text-[11px] text-muted leading-snug px-2.5 pb-2">
                  {t.body}
                </div>
              )}
              {!t.body && <div className="pb-1.5" />}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
