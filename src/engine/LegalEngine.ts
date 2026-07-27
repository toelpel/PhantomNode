/**
 * The legal ladder — Uplink's graduated, telegraphed consequence for being
 * traced home. Getting caught doesn't just spike heat; it opens a case that
 * escalates in stages, each announced a beat before it bites, and each still
 * escapable until the very end:
 *
 *   clear → warned → fined(deadline) → raid(countdown) → seizure (game over)
 *
 * You can PAY the fine to clear the case, or GO DARK during the raid countdown
 * to shake them for a near-miss reward (underground cred up, corp standing down)
 * — mirroring Uplink's gateway-near-miss. Ignore it and the raid seizes the
 * gateway. Pure math; the store drives the state machine + timers.
 */

export type LegalStage = 'clear' | 'warned' | 'fined' | 'raid';

/**
 * Four steps of "how close are they", weakest first — Uplink's Gateway Motion
 * Sensor drove exactly this off a proximity counter that rose as agents closed.
 * Words as well as a colour, always: for colour vision, and because §7 wants the
 * reading on screen rather than implied.
 */
export const PROXIMITY_LABEL = [
  'NOBODY NEAR',
  'SOMEBODY OUTSIDE',
  'MORE THAN ONE',
  'THEY ARE AT THE DOOR',
] as const;

export type ProximityStep = 0 | 1 | 2 | 3;

export const LegalEngine = {
  PROXIMITY_LABEL,

  /**
   * How close they are, derived from the ladder's live state. Reads the case; it
   * never drives it — the raid is decided exactly where it was before, and owning
   * the sensor changes no timing and no consequence. Strictly redundant
   * reinforcement of what the legal notice already says outright (§8a.15).
   *
   * `clear` is nobody-there. A warning is somebody outside; a fine is more than
   * one; and during the raid countdown it climbs to the door as the window closes.
   */
  proximityFor(opts: {
    stage: LegalStage;
    ticksToRaid: number | null;
  }): ProximityStep {
    switch (opts.stage) {
      case 'clear':
        return 0;
      case 'warned':
        return 1;
      case 'fined':
        return 2;
      case 'raid': {
        // Inside the countdown: 2 while there is still room, 3 once it is short.
        const left = opts.ticksToRaid;
        if (left === null) return 3;
        return left <= this.RAID_COUNTDOWN_TICKS / 2 ? 3 : 2;
      }
    }
  },

  /** warning mail → the fine lands. */
  WARN_TO_FINE_TICKS: 160,
  /** fine issued → deadline (miss it and the raid is scheduled). */
  FINE_DEADLINE_TICKS: 520,
  /** raid scheduled → agents at the door. The last window to go dark. */
  RAID_COUNTDOWN_TICKS: 110,

  /** Underground credibility gained for a clean escape. */
  NEAR_MISS_ETHICS: 40,
  /** Reputation dented for going dark (you burned a gateway to do it). */
  NEAR_MISS_RATING: -8,

  /** The fine, scaled by how serious the traced intrusion was (0..1). */
  fineAmount(severity: number): number {
    const s = clamp(severity, 0, 1);
    return Math.round(2000 + s * 9000);
  },

  /**
   * A nastier case moves faster — each stage's fuse shortens with severity, so a
   * serious trace gives you less time to react. Floored so there's always a
   * window.
   */
  stageDelay(baseTicks: number, severity: number): number {
    const s = clamp(severity, 0, 1);
    return Math.max(Math.round(baseTicks * 0.4), Math.round(baseTicks * (1 - s * 0.5)));
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
