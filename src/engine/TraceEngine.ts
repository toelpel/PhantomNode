const TRACE_SPEED_BY_SECURITY = [0, 0.3, 0.6, 1.0, 1.8, 3.0] as const;

/**
 * Per-tick dwell escalation. The longer you sit on a live connection, the
 * faster the trace climbs — so "fast & dirty vs slow & clean" is a continuous
 * decision, not a set of fixed per-phase taxes.
 */
const DWELL_RATE = 0.015; // extra multiplier per tick connected
const DWELL_CAP = 1.5; // caps the ramp at +150% (→ 2.5× base)

/**
 * Per-phase heat. Investigators are calmest while you're still handshaking and
 * hottest while you're rummaging with root; scrubbing runs a touch cooler.
 * Keeps each phase feeling distinct instead of a uniform bar.
 */
const PHASE_FACTOR: Record<string, number> = {
  connecting: 0.5,
  proxies: 1.0,
  password: 1.1,
  access: 1.2,
  cleaning: 0.85,
};

export class TraceEngine {
  static getTraceSpeed(securityLevel: number): number {
    return TRACE_SPEED_BY_SECURITY[securityLevel] ?? 0;
  }

  static tick(current: number, speed: number): number {
    return Math.min(100, current + speed);
  }

  /** Multiplier that grows with how long the connection has been live. */
  static dwellMultiplier(elapsedTicks: number): number {
    return 1 + Math.min(DWELL_CAP, Math.max(0, elapsedTicks) * DWELL_RATE);
  }

  /** Heat multiplier for the current hack phase. Unknown phases → 1. */
  static phaseFactor(phase: string): number {
    return PHASE_FACTOR[phase] ?? 1;
  }

  /**
   * Persistent-heat penalty to the base trace speed. Heat carries across hacks
   * within an identity, so a hot agent is measurably harder to run until it
   * cools. 1 at heat 0 → 1.5 at heat 100.
   */
  static heatMultiplier(heat: number): number {
    return 1 + Math.max(0, Math.min(100, heat)) / 200;
  }

  /**
   * The live trace rate = base (security × route mitigation, fixed at connect)
   * × dwell ramp × phase heat. Computed every tick from session state so the
   * pressure responds to how the player is actually playing.
   */
  static effectiveSpeed(
    baseSpeed: number,
    elapsedTicks: number,
    phase: string,
  ): number {
    return (
      baseSpeed *
      this.dwellMultiplier(elapsedTicks) *
      this.phaseFactor(phase)
    );
  }

  /**
   * Slowdown factor based on bounce-route depth. More legitimate hops slow the
   * trace; player-owned servers further slow it.
   */
  static routeMitigation(routeLength: number, ownedCount: number): number {
    const hopBonus = Math.max(1, routeLength - 1);
    return 1 / (1 + hopBonus * 0.18 + ownedCount * 0.15);
  }

  /**
   * Returns which bounce node investigators are currently sitting on based on
   * how many logs remain uncleaned and how far escalation has progressed.
   */
  static getCurrentTraceNode(
    bounceRoute: string[],
    logsCleaned: string[],
    escalationProgress: number,
  ): string | null {
    const dirty = bounceRoute.filter(
      (id) => id !== 'gateway' && !logsCleaned.includes(id),
    );
    if (dirty.length === 0) return null;
    const reversed = [...bounceRoute].reverse();
    const nodeIndex = Math.floor(
      (escalationProgress / 100) * Math.max(1, dirty.length),
    );
    return reversed[Math.min(nodeIndex, reversed.length - 1)] ?? null;
  }

  static isGatewayReached(
    escalationProgress: number,
    uncleanedCount: number,
  ): boolean {
    return escalationProgress >= 100 && uncleanedCount > 0;
  }
}
