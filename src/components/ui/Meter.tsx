/**
 * The one way this OS draws a level.
 *
 * Before this, the same idea was expressed three different ways: Unicode
 * `'■'.repeat(n) + '□'.repeat(5-n)` rendered as *text* (HardwareManager,
 * MissionBoard security), drawn segment bars on the NetMap cards, and hairline
 * fill rails in the TraceHUD. The Unicode variant was the worst of the three —
 * it renders with uneven gaps in JetBrains Mono, ignores the palette, and was
 * tinted accent-cyan, which the colour roles reserve for money and progress.
 *
 * Two shapes, one grammar:
 *   `segments` — discrete steps (security 1–5, hardware tiers). Notches.
 *   `bar`      — a continuous 0..1 fill (trace, progress).
 */
export type MeterTone = 'primary' | 'accent' | 'warn' | 'danger' | 'muted';

const TONE_HEX: Record<MeterTone, string> = {
  primary: 'rgb(var(--color-primary))',
  accent: 'rgb(var(--color-accent))',
  warn: 'rgb(var(--color-trace-warm))',
  danger: 'rgb(var(--color-danger))',
  muted: 'rgb(var(--color-muted))',
};

interface SegmentMeterProps {
  /** Current value. */
  value: number;
  /** Value at which the meter is full. */
  max: number;
  /**
   * Hard cap on how many notches are ever drawn. A meter is a *shape to
   * compare*, not a tally: RAM caps at 256, and drawing 256 notches flooded the
   * row and overlapped its own label. Above this, the scale compresses and the
   * fill is proportional — the same thing the old `bar()` helper did with its
   * fixed `scale = 5`.
   */
  scale?: number;
  tone?: MeterTone;
  /**
   * Notches beyond this index render in `overTone` — used to show the part of
   * a value that was *added* (e.g. security a host gained by hardening) so the
   * delta is legible in the meter itself rather than only in a caption.
   */
  baseline?: number;
  overTone?: MeterTone;
  /** Width of one notch in px. */
  segWidth?: number;
  height?: number;
  className?: string;
  title?: string;
}

export function SegmentMeter({
  value,
  max,
  scale = 10,
  tone = 'primary',
  baseline,
  overTone = 'warn',
  segWidth = 7,
  height = 8,
  className = '',
  title,
}: SegmentMeterProps) {
  const safeMax = Math.max(1, max);
  const clamped = Math.max(0, Math.min(safeMax, value));
  // One notch per unit while that stays legible; above `scale`, compress.
  const notches = Math.min(safeMax, scale);
  const toNotches = (v: number) =>
    safeMax <= scale ? Math.round(v) : Math.round((v / safeMax) * notches);
  const lit = Math.max(0, Math.min(notches, toNotches(clamped)));
  const base =
    baseline == null
      ? lit
      : Math.max(0, Math.min(lit, toNotches(Math.max(0, baseline))));
  return (
    <span
      className={`inline-flex items-center gap-[2px] align-middle ${className}`}
      title={title ?? `${Math.round(clamped)} / ${safeMax}`}
      role="img"
      aria-label={`${Math.round(clamped)} of ${safeMax}`}
    >
      {Array.from({ length: notches }).map((_, i) => {
        const on = i < lit;
        const over = on && i >= base;
        const hex = over ? TONE_HEX[overTone] : TONE_HEX[tone];
        return (
          <span
            key={i}
            style={{
              width: segWidth,
              height,
              background: on ? hex : 'transparent',
              // Unlit notches keep a hairline so the scale is always readable —
              // "2 of 5" must be legible, not just "2".
              boxShadow: on ? undefined : 'inset 0 0 0 1px rgb(var(--color-border))',
            }}
          />
        );
      })}
    </span>
  );
}

interface BarMeterProps {
  /** 0..1. */
  fraction: number;
  tone?: MeterTone;
  height?: number;
  /** Glow the fill — reserve for live/danger readouts, not static stats. */
  lit?: boolean;
  className?: string;
  title?: string;
}

export function BarMeter({
  fraction,
  tone = 'primary',
  height = 3,
  lit = false,
  className = '',
  title,
}: BarMeterProps) {
  const f = Math.max(0, Math.min(1, fraction));
  const hex = TONE_HEX[tone];
  return (
    <span
      className={`block w-full bg-border/70 ${className}`}
      style={{ height }}
      title={title}
      role="img"
      aria-label={`${Math.round(f * 100)}%`}
    >
      <span
        className="block h-full"
        style={{
          width: `${f * 100}%`,
          background: hex,
          boxShadow: lit && f > 0 ? `0 0 6px ${hex}` : undefined,
          transition: 'width 300ms linear',
        }}
      />
    </span>
  );
}
