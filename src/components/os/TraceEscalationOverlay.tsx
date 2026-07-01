import { useNetworkStore } from '../../store/networkStore';

/**
 * Full-screen passive-trace escalation warning shown after a forced/dirty
 * disconnect (trace.active). Shared by Desktop and the Mobile Shell so both
 * carry the identical "clean your logs now" pressure. Pointer-transparent.
 */
export function TraceEscalationOverlay() {
  const progress = useNetworkStore((s) => s.trace.progress);
  return (
    <div className="fixed inset-0 pointer-events-none z-[15000]">
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, transparent 30%, rgba(255,51,85,0.18) 90%)',
          opacity: 0.6 + progress / 250,
          transition: 'opacity 0.4s',
        }}
      />
      <div className="absolute top-7 left-1/2 -translate-x-1/2 text-danger font-mono text-xs tracking-[0.4em] glitch glow-text-red text-center px-4">
        ⚠ TRACE ESCALATION · {Math.round(progress)}% · CLEAN LOGS NOW
      </div>
    </div>
  );
}
