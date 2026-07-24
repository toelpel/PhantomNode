/**
 * The live CPU priority pool — Uplink's `SvbCycle`, the core of its moment-to-
 * moment loop. Total CPU is ONE budget, split across every task running at the
 * same time by a per-task priority, and adjustable live: `progress += budget ×
 * priority`. Dump 80% into the transfer you need now and let the rest crawl.
 *
 * This is the direct structural answer to the "four isolated skill-check
 * tollbooths" critique: the concurrent tasks stop being self-contained and
 * start COMPETING for one budget while the trace runs. It is additive to the
 * LoadoutEngine cap (how many tools you may bring) — this governs how the cycles
 * are spent among the ones actually running.
 *
 * Mapping (see #221): the hand-played bypass minigames stay sequential, so the
 * pool's home is the `access` free-roam phase, where bandwidth-gated exfil
 * (#220) makes several durational transfers run at once. It allocates across
 * THOSE.
 *
 * Pure allocation math. Tasks carry a raw `weight`; the engine normalises the
 * weights to priorities summing to 1.0 at rate-time, so each slider is an
 * independent knob and Σ can never drift off 1 — adding or finishing a task
 * just re-normalises the rest. Total throughput is always exactly the budget.
 */

/** Starter gateway CPU capacity (2 slots × level 1) → budget 1.0. */
const BASELINE_CPU = 2;
/** Budget gained per doubling of CPU capacity over the baseline. */
const BUDGET_PER_DOUBLING = 0.7;
/** Slider range for a task's raw priority weight. */
export const WEIGHT_MIN = 1;
export const WEIGHT_MAX = 5;

export const CpuPoolEngine = {
  BASELINE_CPU,
  WEIGHT_MIN,
  WEIGHT_MAX,

  /**
   * Cycle budget per tick from the gateway's CPU capacity (cpuSlots × cpuLevel).
   * Baseline gateway = 1.0 (one task at full speed, or two at half). Deliberately
   * compressive — a maxed CPU lands near ~5, so it buys real parallelism without
   * making the pool trivial. Floored so it is always a positive budget.
   */
  budgetFor(cpuCapacity: number): number {
    const cap = Math.max(1, cpuCapacity);
    return Math.max(0.5, 1 + BUDGET_PER_DOUBLING * Math.log2(cap / BASELINE_CPU));
  },

  /** Weights → priorities summing to 1.0 (equal split if every weight is 0). */
  normalize(weights: number[]): number[] {
    if (weights.length === 0) return [];
    const sum = weights.reduce((a, w) => a + Math.max(0, w), 0);
    if (sum <= 0) return weights.map(() => 1 / weights.length);
    return weights.map((w) => Math.max(0, w) / sum);
  },

  /**
   * Per-task progress rate this tick: `budget × priority`, priorities from the
   * normalised weights. Σ rates === budget exactly (throughput conserved), so
   * raising one task's weight speeds it and slows the rest by the same total.
   */
  rates(weights: number[], budget: number): number[] {
    return this.normalize(weights).map((p) => p * budget);
  },

  /** Equal starting weights for N tasks. */
  equalWeights(n: number): number[] {
    return Array.from({ length: n }, () => 1);
  },
} as const;
