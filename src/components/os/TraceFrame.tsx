import { motion } from 'framer-motion';

/**
 * TraceFrame — the trace as an ambient screen-edge property.
 *
 * A ~3px inset frame around the whole viewport rendered as four fixed edge
 * elements. At rest the frame sits in `primary-ghost` (barely-there). The
 * "fill" edges layer on top and grow with the trace fraction.
 *
 * Two modes:
 *  - `idle`: peripheral, always-on. Only the BOTTOM edge fills left→right in
 *    `primary-dim`, proportional to the passive trace. Subtle background dread.
 *  - `hack`: the frame IS the active trace — a burning fuse filling CLOCKWISE
 *    from the top-left across all four edges (top → right → bottom → left).
 *    Colour ramps dim → warm → danger; at ≥75% the frame gets a danger bleed.
 *
 * Motion is transform/opacity only (scaleX/scaleY per edge with the correct
 * transform-origin) so it stays cheap at 4× game speed — no layout thrash.
 */

const FRAME_INSET = 3; // px — how far the frame sits in from the viewport edge
const EDGE = 2; // px — visual thickness of each edge line

const PRIMARY_GHOST = 'var(--color-primary-ghost)';
const PRIMARY_DIM = 'var(--color-primary-dim)';
const TRACE_WARM = 'var(--color-trace-warm)';
const DANGER = 'var(--color-danger)';

export type TraceFrameMode = 'idle' | 'hack';

interface TraceFrameProps {
  /** Trace fraction, 0..1. Idle = passive trace, hack = active trace. */
  fraction: number;
  mode: TraceFrameMode;
}

/** Colour ramp shared by the frame fill and the hack numeral. */
export function traceColor(fraction: number): string {
  if (fraction >= 0.75) return DANGER;
  if (fraction >= 0.5) return TRACE_WARM;
  return PRIMARY_DIM;
}

/**
 * Split a 0..1 fraction into four per-edge fills for the clockwise fuse.
 * Each edge owns a quarter of the total burn: top [0,.25], right [.25,.5],
 * bottom [.5,.75], left [.75,1]. Returns each edge's local 0..1 fill.
 */
function clockwiseSegments(fraction: number): {
  top: number;
  right: number;
  bottom: number;
  left: number;
} {
  const seg = (start: number) =>
    Math.max(0, Math.min(1, (fraction - start) / 0.25));
  return {
    top: seg(0),
    right: seg(0.25),
    bottom: seg(0.5),
    left: seg(0.75),
  };
}

export function TraceFrame({ fraction, mode }: TraceFrameProps) {
  const f = Math.max(0, Math.min(1, fraction));
  const fill = mode === 'hack' ? traceColor(f) : PRIMARY_DIM;
  const danger = mode === 'hack' && f >= 0.75;

  // Per-edge fill amounts.
  const seg =
    mode === 'hack'
      ? clockwiseSegments(f)
      : { top: 0, right: 0, bottom: f, left: 0 };

  const linear = { ease: 'linear' as const, duration: 0.4 };

  // Base rail (the always-on ghost outline) sits under the fills.
  const railStyle: React.CSSProperties = {
    position: 'fixed',
    background: PRIMARY_GHOST,
    zIndex: 16000,
    pointerEvents: 'none',
  };
  const fillStyleBase: React.CSSProperties = {
    position: 'fixed',
    background: fill,
    zIndex: 16001,
    pointerEvents: 'none',
    willChange: 'transform',
  };

  // Horizontal edges span the full width; vertical edges span the full height.
  const hRail: React.CSSProperties = {
    ...railStyle,
    left: FRAME_INSET,
    right: FRAME_INSET,
    height: EDGE,
  };
  const vRail: React.CSSProperties = {
    ...railStyle,
    top: FRAME_INSET,
    bottom: FRAME_INSET,
    width: EDGE,
  };

  return (
    <div className="pointer-events-none" aria-hidden>
      {/* Always-on ghost rail on all four edges. */}
      <div style={{ ...hRail, top: FRAME_INSET }} />
      <div style={{ ...hRail, bottom: FRAME_INSET }} />
      <div style={{ ...vRail, left: FRAME_INSET }} />
      <div style={{ ...vRail, right: FRAME_INSET }} />

      {/* TOP — fills left→right (transform-origin left). */}
      <motion.div
        style={{
          ...fillStyleBase,
          top: FRAME_INSET,
          left: FRAME_INSET,
          right: FRAME_INSET,
          height: EDGE,
          transformOrigin: 'left center',
        }}
        animate={{ scaleX: seg.top, backgroundColor: fill }}
        transition={linear}
      />

      {/* RIGHT — fills top→bottom (transform-origin top). */}
      <motion.div
        style={{
          ...fillStyleBase,
          top: FRAME_INSET,
          bottom: FRAME_INSET,
          right: FRAME_INSET,
          width: EDGE,
          transformOrigin: 'center top',
        }}
        animate={{ scaleY: seg.right, backgroundColor: fill }}
        transition={linear}
      />

      {/* BOTTOM — clockwise fills right→left; idle fills left→right. */}
      <motion.div
        style={{
          ...fillStyleBase,
          bottom: FRAME_INSET,
          left: FRAME_INSET,
          right: FRAME_INSET,
          height: EDGE,
          transformOrigin:
            mode === 'hack' ? 'right center' : 'left center',
        }}
        animate={{ scaleX: seg.bottom, backgroundColor: fill }}
        transition={linear}
      />

      {/* LEFT — fills bottom→top (transform-origin bottom). */}
      <motion.div
        style={{
          ...fillStyleBase,
          top: FRAME_INSET,
          bottom: FRAME_INSET,
          left: FRAME_INSET,
          width: EDGE,
          transformOrigin: 'center bottom',
        }}
        animate={{ scaleY: seg.left, backgroundColor: fill }}
        transition={linear}
      />

      {/* Danger bleed — a 2px outer glow that appears at >=75% in hack mode. */}
      {danger && (
        <motion.div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 15999,
            pointerEvents: 'none',
            boxShadow: `inset 0 0 0 ${EDGE}px ${DANGER}`,
            filter: `drop-shadow(0 0 6px ${DANGER})`,
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0.5, 0.9, 0.5] }}
          transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
        />
      )}
    </div>
  );
}
