import { AnimatePresence, motion } from 'framer-motion';
import { useUIStore, type ToastKind } from '../../store/uiStore';

const TONE: Record<
  ToastKind,
  { border: string; text: string; glow: string; label: string }
> = {
  info: { border: '#1e2430', text: '#00c8ff', glow: '', label: 'INFO' },
  success: { border: '#00ff88', text: '#00ff88', glow: 'glow-green', label: 'OK' },
  warning: { border: '#ffaa00', text: '#ffaa00', glow: 'glow-orange', label: '!!' },
  achievement: {
    border: '#00ff88',
    text: '#00ff88',
    glow: 'glow-green',
    label: '★',
  },
  event: { border: '#6644cc', text: '#aa88ff', glow: 'glow-purple', label: '⌖' },
};

export function ToastStack() {
  const toasts = useUIStore((s) => s.toasts);
  const removeToast = useUIStore((s) => s.removeToast);

  return (
    <div
      className="toast-stack fixed top-[110px] right-4 z-[13000] flex flex-col gap-2 font-mono pointer-events-none"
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
              className={`border bg-surface/95 backdrop-blur-sm p-2.5 cursor-pointer pointer-events-auto ${tone.glow}`}
              style={{ borderColor: tone.border }}
              onClick={() => removeToast(t.id)}
            >
              <div className="flex items-center justify-between mb-0.5">
                <span
                  className="text-[10px] tracking-[0.3em]"
                  style={{ color: tone.text }}
                >
                  [{tone.label}] {t.title}
                </span>
                <span className="text-[9px] text-muted">[×]</span>
              </div>
              {t.body && (
                <div className="text-[11px] text-muted leading-snug">
                  {t.body}
                </div>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
