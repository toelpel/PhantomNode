import { LogEngine, type HopLogState } from './LogEngine';

/**
 * The asynchronous pursuer, walked over ticks — the spatial counterpart to
 * LogEngine.traceLog (which resolves the whole chain at once). A tracer starts
 * at the target and walks the player's *saved* bounce route back toward the
 * gateway, one hop every {@link TICKS_PER_HOP}, but only through hops whose logs
 * it can pass (LogEngine.passesHop, rank-gated). It stalls at the first hop it
 * can't get through — the trail goes cold — and reaching the gateway is a catch.
 *
 * Progress is monotonic: `passed` only ever increases, so scrubbing a hop the
 * tracer already walked through doesn't un-ring the bell — you have to scrub a
 * hop *before* it arrives. That is the whole race the LogViewer plays into.
 *
 * Pure — no store/React. The store persists the {@link TracerState} and calls
 * {@link advance} on a crossed()-schedule; the NetMap renders {@link currentNode}.
 */

export interface TracerState {
  id: string;
  /** The player's saved bounce route, source(gateway)→target. */
  route: string[];
  /** Pursuer rank — an elite (GHOST_7) rank undeletes / sees through overwrites. */
  rank: number;
  /** Hops walked back from the target so far (monotonic). */
  passed: number;
  /** Tick of the last committed hop advance. */
  lastTick: number;
  /** The node it's stuck on (trail cold), or null while walking / caught. */
  stalledAt: string | null;
  /** True once it reaches the gateway — you're identified. */
  caught: boolean;
  /**
   * Handle of the operator behind it, when one is known. Present on a pursuer
   * that came from a **bounty** somebody accepted; absent on the anonymous
   * high-heat FSB pursuer, which has no face by design. Optional so pre-bounty
   * saves load unchanged.
   */
  handle?: string;
  /** The bounty contract this pursuit was hired under, if any. */
  bountyId?: string;
}

/** Ticks the tracer takes to walk one hop. Long enough to give a scrub window. */
export const TICKS_PER_HOP = 40;

export const TracerEngine = {
  TICKS_PER_HOP,

  /** Spawn a tracer at the target end of a saved route. */
  spawn(id: string, route: string[], rank: number, startedTick: number): TracerState {
    return { id, route, rank, passed: 0, lastTick: startedTick, stalledAt: null, caught: false };
  },

  /** The node the tracer currently sits on (target-side, walking home). */
  currentNode(t: TracerState): string | null {
    const idx = t.route.length - 1 - t.passed;
    return t.route[Math.max(0, idx)] ?? null;
  },

  /**
   * Advance the tracer to `currentTick` given the live scrub state. Commits one
   * hop per elapsed TICKS_PER_HOP while it can pass; stalls at the first hop it
   * can't; sets `caught` on reaching the gateway. Returns a new state.
   */
  advance(
    t: TracerState,
    currentTick: number,
    stateOf: (serverId: string) => HopLogState,
  ): TracerState {
    if (t.caught) return t;
    let passed = t.passed;
    let lastTick = t.lastTick;
    let stalledAt: string | null = null;
    let caught = false;
    let budget = Math.floor((currentTick - lastTick) / TICKS_PER_HOP);
    while (budget > 0) {
      const currentIndex = t.route.length - 1 - passed;
      if (currentIndex <= 0) {
        caught = true; // already home
        break;
      }
      const r = LogEngine.passesHop(stateOf(t.route[currentIndex]!), t.rank);
      if (!r.passes) {
        stalledAt = t.route[currentIndex]!; // trail cold here — waits
        break;
      }
      passed++;
      budget--;
      lastTick += TICKS_PER_HOP;
      if (t.route.length - 1 - passed === 0) {
        caught = true; // reached the gateway
        break;
      }
    }
    return { ...t, passed, lastTick, stalledAt, caught };
  },

  /** Walking = not caught and not stalled (still closing in). */
  isWalking(t: TracerState): boolean {
    return !t.caught && t.stalledAt === null;
  },
};
