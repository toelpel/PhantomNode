import type { Software } from '../types/player';

/**
 * The Trace-Tracker instrument — how much of the trace you can actually READ.
 *
 * Uplink sold Trace_Tracker as an information ladder, not a power ladder
 * (game/data/data.cpp): v1 reported a bare "trace in progress", v2 added the
 * percentage, v3 the time remaining, v4 an exact estimate. Nothing about the
 * trace itself changed — only what the HUD was able to tell you about it.
 *
 * We shipped two Trace-Tracker SKUs (¢1,900 / ¢3,800) advertising "trace ETA"
 * and "which bounce hop is being traced", and *nothing in the app read the
 * category* — the HUD, the hack overlay and the mobile status bar all printed an
 * exact percentage from tick 0, for free. Same dead-purchase defect the Phase
 * 5.12 audit found in `hardware.encryption`, and the same fix: the engine now
 * applies the number the shop quotes.
 *
 * Three tiers:
 *   0 — no tracker. The screen-edge TraceFrame still burns (that channel is
 *       atmosphere and stays free, per §8a.15) and you get a coarse four-step
 *       band, so bailing is always an informed decision. No digits.
 *   1 — the exact percentage, the live per-tick rate, and the ETA.
 *   2 — plus which bounce hop the investigators are sitting on.
 *
 * Deliberately NOT gated on the session loadout: this is an instrument bolted to
 * the HUD, not a payload. Spending one of four combat slots on "being able to
 * read the dial" is a trap, not a decision — so ownership is enough, and
 * `LoadoutEngine` keeps the category out of the picker entirely.
 */

export type TraceFidelity = 0 | 1 | 2;

/** Highest fidelity the catalogue can reach. */
export const TRACE_FIDELITY_MAX: TraceFidelity = 2;

export interface TraceBand {
  /** Coarse word shown in place of digits at fidelity 0. */
  label: string;
  /** 0..3, low → high. */
  index: 0 | 1 | 2 | 3;
  /** Should this band read as danger (colour + glitch)? */
  danger: boolean;
}

/**
 * Band edges. Deliberately coarser than, and not aligned to, the mechanical
 * thresholds (the 75% bail warning, the 70% HUD danger flip) — an unaided
 * reading tells you the shape of the trouble, never the exact tripwire.
 */
const BAND_EDGES = [25, 55, 80] as const;
const BAND_LABELS = ['QUIET', 'RISING', 'CLOSE', 'CRITICAL'] as const;

/** How many steps a fidelity-0 bar is quantised into. */
export const TRACE_BAND_COUNT = BAND_LABELS.length;

export const TraceReadout = {
  /**
   * Fidelity from the best Trace-Tracker the gateway owns and can run. A
   * version above the catalogue clamps to the ceiling rather than inventing a
   * tier, so adding a v3 SKU can never accidentally unlock a readout that
   * doesn't exist yet.
   */
  fidelityFor(tool: Pick<Software, 'version'> | undefined | null): TraceFidelity {
    if (!tool) return 0;
    const v = Math.floor(tool.version);
    if (!Number.isFinite(v) || v < 1) return 0;
    return Math.min(TRACE_FIDELITY_MAX, v) as TraceFidelity;
  },

  /** The coarse reading an unaided agent gets. */
  band(pct: number): TraceBand {
    const p = clamp(pct, 0, 100);
    let index: 0 | 1 | 2 | 3 = 3;
    for (let i = 0; i < BAND_EDGES.length; i += 1) {
      if (p < BAND_EDGES[i]!) {
        index = i as 0 | 1 | 2;
        break;
      }
    }
    return { label: BAND_LABELS[index]!, index, danger: index >= 2 };
  },

  /** Exact digits? Fidelity 1+. */
  showsPercent(f: TraceFidelity): boolean {
    return f >= 1;
  },

  /** Live per-tick climb rate and the ESCALATING flag? Fidelity 1+. */
  showsRate(f: TraceFidelity): boolean {
    return f >= 1;
  },

  /** Ticks-to-landfall? Fidelity 1+ (Uplink's v3). */
  showsEta(f: TraceFidelity): boolean {
    return f >= 1;
  },

  /** Which hop is being traced? Fidelity 2 (our v2's advertised job). */
  showsHop(f: TraceFidelity): boolean {
    return f >= TRACE_FIDELITY_MAX;
  },

  /**
   * Ticks until the trace lands at the current rate. `null` when the trace
   * isn't moving (idle, frozen, already home) — there is no honest estimate to
   * print, and a fabricated one is worse than a blank.
   */
  eta(pct: number, ratePerTick: number): number | null {
    if (!(ratePerTick > 0)) return null;
    const remaining = 100 - clamp(pct, 0, 100);
    if (remaining <= 0) return 0;
    return Math.ceil(remaining / ratePerTick);
  },

  /**
   * What the bar should draw, 0..1. At fidelity 0 the fill is quantised to the
   * band, so a coarse instrument gives a coarse needle instead of leaking the
   * precise value the digits are withholding.
   */
  displayFraction(pct: number, f: TraceFidelity): number {
    const p = clamp(pct, 0, 100);
    if (f >= 1) return p / 100;
    return (this.band(p).index + 1) / TRACE_BAND_COUNT;
  },

  /**
   * The single formatter every surface uses — desktop HUD, hack overlay and the
   * mobile status bar. Phase 5.20's lesson: two surfaces computing the same
   * number two ways diverge, so the class of bug is killed rather than the
   * instance.
   */
  label(pct: number, f: TraceFidelity): string {
    if (f >= 1) return `${Math.round(clamp(pct, 0, 100))}%`;
    return this.band(pct).label;
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
