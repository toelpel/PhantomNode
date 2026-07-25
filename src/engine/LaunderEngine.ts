/**
 * Money laundering — the first *active* heat sink (Casino / gambling sector).
 *
 * Heat has only ever bled off through slow decay. A casino lets a player buy it
 * down on purpose: run dirty credits through the floor and they come back clean
 * minus a fee, and the paper trail that was heating you cools. Pure + engine-side
 * so the curve is unit-testable and free of store/React coupling (mirrors
 * SideChannelEngine / TraceEngine).
 *
 * The two rules that keep it honest:
 *   • it costs a fee (a fraction of the volume washed) — cleaning heat is never
 *     free, so it stays a trade-off against fulfilling contracts;
 *   • a hard PER_VISIT_CAP on heat cleaned, so a maxed heat bar can never be
 *     zeroed in one sitting — you must come back (and the host cooldown gates
 *     how soon), which is what makes it a sink rather than a reset button.
 */
export const LaunderEngine = {
  /** Fee taken by the house, as a fraction of the volume washed. */
  FEE_RATE: 0.15,
  /** Credits of volume that must be washed to clean one point of heat. */
  CREDITS_PER_HEAT: 300,
  /** Most heat a single wash can clean, regardless of volume. */
  PER_VISIT_CAP: 20,

  /**
   * Quote a wash of `amount` credits against `currentHeat`. Returns the fee the
   * house takes (net wallet change is `-fee`), the heat actually cleaned (capped
   * and clamped to what's on the bar), and the raw pre-cap figure for UI. Pure:
   * no clamping of `amount` to the wallet — the caller checks affordability.
   */
  quote(
    amount: number,
    currentHeat: number,
  ): { fee: number; heatCleaned: number; rawCleaned: number } {
    const vol = Math.max(0, amount);
    const fee = Math.round(vol * this.FEE_RATE);
    const rawCleaned = Math.floor(vol / this.CREDITS_PER_HEAT);
    const heatCleaned = Math.max(
      0,
      Math.min(this.PER_VISIT_CAP, rawCleaned, Math.max(0, currentHeat)),
    );
    return { fee, heatCleaned, rawCleaned };
  },
};
