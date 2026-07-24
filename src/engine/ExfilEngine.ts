import { TraceEngine } from './TraceEngine';

/**
 * Bandwidth-gated exfiltration (Uplink split CPU = speed-of-breaking-in from
 * modem = speed-of-getting-loot-out, `copyTime = 45 × size / bandwidth`, and
 * the copy ran *while the trace climbed*). Pulling a file is no longer an
 * instantaneous spike — it takes TIME proportional to the file's size and
 * inversely to your modem, and the trace accrues the whole way. A fat haul on a
 * slow modem is a genuine "can I pull it before the trace lands?" gamble; a
 * maxed modem roughly doubles what you can drag out before the bar catches you.
 *
 * Pure math. The AccessTerminal starts a transfer, advances it per tick, and
 * accrues the trace; bailing mid-transfer loses the loot (that's the gamble).
 * The CPU-priority pool (#221) will later reallocate throughput across several
 * of these running at once — this engine is the per-transfer model it builds on.
 */

/** Base wire throughput in KB per in-game tick, before the modem factor. */
const KB_PER_TICK_BASE = 2500;
/** No transfer is instant (min 1 tick) and none drags past this ceiling. */
const MIN_TICKS = 1;
const DURATION_CAP = 30;
/** Trace accrued per tick, per active transfer — so total exposure ∝ duration. */
const TRACE_PER_TICK = 0.8;

export const ExfilEngine = {
  KB_PER_TICK_BASE,
  DURATION_CAP,
  TRACE_PER_TICK,

  /**
   * How many ticks a `sizeKb` file takes to pull on a given modem level. The
   * modem's calibrated transfer factor (TraceEngine.modemTransferFactor: 1.0 at
   * L1 → ~0.5 at the top) scales the wire time, so a maxed modem roughly halves
   * the duration — and therefore the exposure. Floored at 1, capped so even a
   * full-disk dump is a bounded (if long) gamble rather than a soft lock.
   */
  durationTicks(sizeKb: number, modemLevel: number): number {
    const factor = TraceEngine.modemTransferFactor(modemLevel);
    const raw = Math.ceil((Math.max(0, sizeKb) / KB_PER_TICK_BASE) * factor);
    return Math.max(MIN_TICKS, Math.min(DURATION_CAP, raw));
  },

  /** Trace accrued for one tick of one active transfer. */
  tracePerTick(): number {
    return TRACE_PER_TICK;
  },

  /**
   * Total trace a whole transfer costs on a given modem — derived from the
   * duration, so it scales with size and shrinks with a faster modem exactly as
   * the duration does. This is what replaces the old flat instantaneous spike.
   */
  totalTrace(sizeKb: number, modemLevel: number): number {
    return TRACE_PER_TICK * this.durationTicks(sizeKb, modemLevel);
  },
} as const;
