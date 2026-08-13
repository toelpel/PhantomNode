/**
 * DesktopSubstrate — the wallpaper of the Gateway OS.
 *
 * Before this existed the desktop was a flat `bg-background` fill, which made
 * every window read as a floating div on void rather than as a panel on a
 * machine. The substrate is five pointer-transparent layers, all pure CSS/SVG
 * (no image assets, resolution-independent):
 *
 *   1. `.desk-ambient` — cold uplink wash from the top, warm gateway core glow
 *      low-centre, deep falloff into the corners.
 *   2. `.desk-grid` — a blueprint lattice (32px minors inside 160px majors),
 *      radially masked so it frames the working area instead of tiling flatly.
 *   3. The gateway watermark — a huge, near-invisible concentric diamond
 *      centred on the lower third. It gives the empty lower screen a subject
 *      and quietly repeats the brand mark from the boot screen.
 *   4. `.desk-horizon` — a hairline rule under the watermark so the void has a
 *      floor.
 *   5. `.desk-grain` — drifting luminance noise so the black is never dead.
 *
 * `crt` gates only the theatrical layers (grain). The wallpaper proper stays on
 * regardless, because turning off CRT should calm the screen, not blank it.
 */
interface DesktopSubstrateProps {
  /** Follows the user's CRT toggle — gates the animated grain layer. */
  crt: boolean;
  /**
   * 0..1 trace pressure. Bleeds the ambient wash from green toward danger red
   * as a passive trace climbs, so the room itself reacts before any HUD does.
   */
  heat?: number;
}

export function DesktopSubstrate({ crt, heat = 0 }: DesktopSubstrateProps) {
  const h = Math.max(0, Math.min(1, heat));

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
      <div className="desk-ambient" />
      <div className="desk-grid" />

      {/* Danger wash — invisible at rest, creeps in from the edges under load. */}
      {h > 0.02 && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 120% 90% at 50% 50%, transparent 38%, rgb(var(--color-danger) / 0.30) 100%)',
            opacity: h * 0.55,
            transition: 'opacity 900ms linear',
          }}
        />
      )}

      {/* Gateway watermark — the brand diamond, barely there. */}
      <svg
        className="absolute left-1/2 top-[58%] -translate-x-1/2 -translate-y-1/2"
        width="640"
        height="640"
        viewBox="0 0 200 200"
        fill="none"
        style={{ opacity: 0.042 }}
      >
        <g
          stroke="rgb(var(--color-primary))"
          strokeWidth="0.6"
          strokeLinecap="square"
          strokeLinejoin="miter"
        >
          <path d="M100 12 L188 100 L100 188 L12 100 Z" />
          <path d="M100 34 L166 100 L100 166 L34 100 Z" />
          <path d="M100 62 L138 100 L100 138 L62 100 Z" />
          <path d="M100 0 L100 200 M0 100 L200 100" strokeWidth="0.3" />
          {/* orbit ticks — the only place a circle is allowed, and it is dashed
              so it still reads as machine output rather than decoration */}
          <circle cx="100" cy="100" r="86" strokeWidth="0.3" strokeDasharray="1 7" />
        </g>
        <path d="M92 92 H108 V108 H92 Z" fill="rgb(var(--color-primary))" opacity="0.5" />
      </svg>

      <div className="desk-horizon" style={{ top: '76%' }} />
      <div
        className="desk-horizon"
        style={{ top: '76.6%', opacity: 0.35 }}
      />

      {crt && <div className="desk-grain" />}
    </div>
  );
}
