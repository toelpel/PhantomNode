import type { Backdoor } from '../types/network';
import type { Credential } from '../types/phishing';
import { BackdoorEngine } from './BackdoorEngine';

const TRACE_SPEED_BY_SECURITY = [0, 0.3, 0.6, 1.0, 1.8, 3.0] as const;

/**
 * Per-tick dwell escalation. The longer you sit on a live connection, the
 * faster the trace climbs — so "fast & dirty vs slow & clean" is a continuous
 * decision, not a set of fixed per-phase taxes.
 */
const DWELL_RATE = 0.015; // extra multiplier per tick connected
const DWELL_CAP = 1.5; // caps the ramp at +150% (→ 2.5× base)

/**
 * Per-phase heat for the phases where the clock is the pressure. Investigators
 * are calmest while you're still handshaking and hot while you're forcing the
 * front door; scrubbing runs a touch cooler.
 *
 * NOTE: `access` is deliberately absent — post-breach the passive clock idles
 * (see ACCESS_IDLE_FACTOR + effectiveSpeed). Once you're inside, the trace is
 * driven by the *actions* you take (download / delete / …), not by how long you
 * quietly read around. That's the hybrid model: browsing is cheap, deeds cost.
 */
const PHASE_FACTOR: Record<string, number> = {
  connecting: 0.5,
  proxies: 1.0,
  password: 1.1,
  cleaning: 0.85,
};

/**
 * Passive trace multiplier once you're inside (the `access` phase). Small, and
 * NOT subject to the dwell ramp — sitting on a breached box reading files barely
 * moves the bar. Pressure in access comes from ACTION_TRACE_COST spikes instead.
 */
const ACCESS_IDLE_FACTOR = 0.15;

/**
 * Per-tick escalation step, per bounce hop still holding the player's logs.
 * Once a forced disconnect starts the trace closing in, each hop you haven't
 * scrubbed adds this much every tick — so back-hacking a hop measurably slows
 * the climb, and scrubbing them all shakes the trace off entirely.
 */
const ESCALATION_STEP_PER_HOP = 3;

/**
 * Per-hop route-mitigation weights (see routeMitigation). A hop you control
 * slows the trace hard; a random hop barely helps — the ~10× asymmetry is
 * Uplink's account-on-hop rule and the reason footholds/credentials are
 * load-bearing rather than a mild bonus.
 */
export const RANDOM_HOP_BONUS = 0.04;
export const CTRL_HOP_BONUS = 0.4;

/**
 * Regional blackout (ICS / utility grid). Inducing a blackout on a utility node
 * darkens a region of the map for a window; a hack whose route runs through or
 * against a darkened node runs cooler while the lights are out — self-made,
 * planned cover, the counterpart to the *found* cover traffic of an NPC on a
 * hop. Per darkened node in the route (target included), floored so a fully
 * blacked-out route still races a little. Deliberately a modest per-node
 * discount: the blackout costs heat to induce and is time-boxed.
 */
export const BLACKOUT_PER_NODE = 0.15;
export const BLACKOUT_FLOOR = 0.5;

/**
 * Discrete trace cost of a noisy action taken while inside a host. Reading
 * (cat/peek/ls) is free; pulling data or writing to the box pings the trace.
 * Tunable balance knobs — the hybrid model's whole tension lives here.
 */
export const ACTION_TRACE_COST = {
  /** Copying a file off the box. */
  download: 4,
  /** A write/destructive deed: delete record, plant, drain, trace. */
  deed: 6,
} as const;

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
   * Gateway encryption silicon — the defensive axis. Slows every trace run
   * against you, both the live one while you're connected and the escalation
   * that closes in after a forced disconnect. Level 1 is the stock board
   * (no discount); each level shaves 5%, floored at level 8 → ×0.65.
   *
   * (The HardwareManager has advertised "TRACE RESIST" since Phase 3, but
   * nothing read `hardware.encryption` until now — it was a dead purchase.)
   */
  /**
   * Modem throughput → how much trace a file copy costs. A fat pipe pulls the
   * data faster, so the spike is smaller and you can grab more per breach
   * before the bar catches you. Level 1 is the stock board (full cost); each
   * level shaves ~14%, so a maxed modem lands just shy of the ×0.5 floor —
   * roughly twice the haul per breach, and the floor stays a real guard rail
   * rather than a decorative one the curve can never reach.
   *
   * This is the modem's real job. Before it, the axis fed exactly one gate
   * (`bandwidth`) that exactly one tool in the catalogue asked for, while the
   * HardwareManager advertised a "hack speed" bonus nothing implemented.
   */
  static modemTransferFactor(level: number): number {
    const l = Math.max(1, Math.floor(level));
    return Math.max(0.5, 1 / (1 + (l - 1) * 0.14));
  }

  static encryptionMitigation(level: number): number {
    const l = Math.max(1, Math.floor(level));
    return Math.max(0.65, 1 - (l - 1) * 0.05);
  }

  /**
   * The live trace rate. During the front-door phases it's base (security ×
   * route mitigation, fixed at connect) × dwell ramp × phase heat, so "fast &
   * dirty vs slow & clean" is a continuous decision while you're breaking in.
   *
   * Once you're inside (`access`) the clock idles at a low flat rate with NO
   * dwell ramp — you can look around and read files without the bar racing.
   * The cost of *doing* things in there comes from ACTION_TRACE_COST spikes.
   */
  static effectiveSpeed(
    baseSpeed: number,
    elapsedTicks: number,
    phase: string,
  ): number {
    if (phase === 'access') {
      return baseSpeed * ACCESS_IDLE_FACTOR;
    }
    return (
      baseSpeed *
      this.dwellMultiplier(elapsedTicks) *
      this.phaseFactor(phase)
    );
  }

  /**
   * The order the player retreats along while back-hacking during an
   * escalation: target-side first, walking back toward home. The gateway is
   * never counted — it's the box you're defending, not a hop you scrub.
   */
  static backHackOrder(bounceRoute: string[]): string[] {
    return [...bounceRoute].reverse().filter((id) => id !== 'gateway');
  }

  /**
   * Bounce hops (excl. gateway) that still hold the player's logs — the set the
   * escalation climbs on, and the set the player is racing to clear.
   */
  static uncleanedHops(
    bounceRoute: string[],
    logsCleaned: string[],
  ): string[] {
    return this.backHackOrder(bounceRoute).filter(
      (id) => !logsCleaned.includes(id),
    );
  }

  /**
   * The next hop the player can back-hack (the outermost still-dirty node), or
   * null when the whole route is scrubbed and the trace is shaken.
   */
  static nextBackHackNode(
    bounceRoute: string[],
    logsCleaned: string[],
  ): string | null {
    return this.uncleanedHops(bounceRoute, logsCleaned)[0] ?? null;
  }

  /**
   * Per-tick escalation step for a given number of still-dirty hops. Every hop
   * you scrub drops the next tick's climb; clearing them all stops it (handled
   * by the caller, which shakes the trace at zero).
   */
  static escalationStep(uncleanedCount: number): number {
    return ESCALATION_STEP_PER_HOP * Math.max(1, uncleanedCount);
  }

  /**
   * Slowdown factor based on bounce-route depth, dominated by whether you
   * *control* the hops. Uplink's TimeToTrace: a relay you have an account on is
   * traced through slowly; a random hop is traced through ~10× faster, so it
   * barely slows anything. A route of hops you don't own is nearly worthless —
   * the whole point of routing is to bounce through boxes you hold.
   *
   * "Controlled" means a live foothold (`BackdoorEngine.isLive`) OR a held,
   * non-cold credential — either way you have a way in, so you can bend that
   * relay's logging on the way through. It deliberately does NOT mean `hacked`:
   * that flag is permanent, so every box you ever cracked would discount every
   * future route forever, ratcheting one way and fighting the wear system (M3).
   * A foothold/credential expires — so the discount comes and goes with it, and
   * today's target becomes tomorrow's relay.
   *
   * The asymmetry (`CTRL_HOP_BONUS` ≈ 10× `RANDOM_HOP_BONUS`) is the whole
   * mechanic; both are exported so the routing economy is one tuning edit.
   */
  /** A held credential counts if it hasn't rotated cold. */
  static isCredentialLive(cred: Credential | undefined, currentTick: number): boolean {
    return !!cred && (cred.rotatesAtTick == null || currentTick < cred.rotatesAtTick);
  }

  /**
   * Do you have a way into this hop right now — a live foothold or a held,
   * non-cold credential? The single definition of "controlled" shared by
   * startHack and the pre-hack readouts, so the number quoted is the number
   * applied.
   */
  static hopControlled(
    backdoor: Backdoor | undefined,
    cred: Credential | undefined,
    currentTick: number,
  ): boolean {
    return (
      BackdoorEngine.isLive(backdoor, currentTick) ||
      this.isCredentialLive(cred, currentTick)
    );
  }

  /**
   * Trace multiplier from a regional blackout: ≤1, one BLACKOUT_PER_NODE step
   * per route node that is currently darkened, floored at BLACKOUT_FLOOR. Pure —
   * caller passes the route (target as the last node) and the set of darkened
   * server ids that are still within their window. A route touching no darkened
   * node returns 1 (no effect).
   */
  static blackoutMitigation(
    routeNodeIds: readonly string[],
    darkened: ReadonlySet<string>,
  ): number {
    if (darkened.size === 0) return 1;
    const hit = routeNodeIds.filter((id) => darkened.has(id)).length;
    if (hit === 0) return 1;
    return Math.max(BLACKOUT_FLOOR, 1 - hit * BLACKOUT_PER_NODE);
  }

  static routeMitigation(routeLength: number, controlledCount: number): number {
    const hopBonus = Math.max(0, routeLength - 1);
    const controlled = Math.max(0, Math.min(controlledCount, hopBonus));
    const random = hopBonus - controlled;
    return (
      1 / (1 + random * RANDOM_HOP_BONUS + controlled * CTRL_HOP_BONUS)
    );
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
