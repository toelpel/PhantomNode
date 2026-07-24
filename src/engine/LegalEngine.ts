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

export const LegalEngine = {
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
