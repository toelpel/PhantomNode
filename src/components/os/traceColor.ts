/**
 * Shared trace colour ramp + tokens for the TraceFrame and any consumer that
 * needs to colour-match the trace (e.g. HackOverlay's numeral). Kept in its own
 * module so the component files stay component-only for fast refresh.
 */

export const PRIMARY_GHOST = 'rgb(var(--color-primary-ghost))';
export const PRIMARY_DIM = 'rgb(var(--color-primary-dim))';
export const TRACE_WARM = 'rgb(var(--color-trace-warm))';
export const DANGER = 'rgb(var(--color-danger))';

/** Colour ramp shared by the frame fill and the hack numeral. */
export function traceColor(fraction: number): string {
  if (fraction >= 0.75) return DANGER;
  if (fraction >= 0.5) return TRACE_WARM;
  return PRIMARY_DIM;
}
