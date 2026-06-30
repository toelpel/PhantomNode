const TRACE_SPEED_BY_SECURITY = [0, 0.3, 0.6, 1.0, 1.8, 3.0] as const;

export class TraceEngine {
  static getTraceSpeed(securityLevel: number): number {
    return TRACE_SPEED_BY_SECURITY[securityLevel] ?? 0;
  }

  static tick(current: number, speed: number): number {
    return Math.min(100, current + speed);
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
