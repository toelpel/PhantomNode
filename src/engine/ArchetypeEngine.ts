import type { ServerType, WorldServer } from '../types/network';

/**
 * A server's *archetype* is its personality as a target — what kind of place it
 * is to break into, decoupled from its raw `securityLevel`. Security drives how
 * hard the minigames are; the archetype drives *which approach the target is
 * about*. The two are deliberately orthogonal: a low-security Maze can still
 * have a deep internal LAN, and a high-security Fortress can lack one.
 *
 * This is the single source of truth the three "approach" gates consult instead
 * of their old hard-coded `securityLevel >= 4` checks:
 *   • SentinelEngine.hasSentinel + the Sentinel's start bias   (this slice, A1)
 *   • LanEngine.hasLan                                          (A2, #66)
 *   • PhishingEngine.profileFor wariness                        (A3, #67)
 *
 * Pure (no React, no store access) so the whole model is testable with
 * hand-built fixtures — mirrors SentinelEngine / LanEngine / TraceEngine.
 *
 * Each archetype rewards one approach and punishes another:
 *   fortress — hard front door, fields a Sentinel. Rewards phishing the
 *              maintainer first (blind spot) or re-entry via a foothold.
 *   maze     — thin shell, deep internal LAN. Rewards the LAN suite + speed.
 *   watched  — soft everything, but notices your access logs fast. Rewards
 *              discipline (scrub + leave); punishes dwelling.
 *   legacy   — low stakes, few files, yields information rather than cash. The
 *              "read the files" archetype — feeds the Investigation Board (#64).
 *   adaptive — a Sentinel that boots hot and learns fast. Rewards varying your
 *              approach / the AI-Disrupter; punishes repetition.
 */
export type ServerArchetype = 'fortress' | 'maze' | 'watched' | 'legacy' | 'adaptive';

/**
 * The tuning surface. One profile per archetype — balancing is a single-table
 * edit. Only `hasSentinel` / `sentinelStartBias` are consumed in A1; the rest
 * are the levers later slices point their gates at (noted per field).
 */
export interface ArchetypeProfile {
  archetype: ServerArchetype;
  /** Fields an Adaptive Sentinel this session (SentinelEngine). Consumed: A1. */
  hasSentinel: boolean;
  /** Added to the Sentinel's BASE_CONFIDENCE at start — Adaptive boots hot. Consumed: A1. */
  sentinelStartBias: number;
  /** Opens into an internal LAN after auth (LanEngine). Consumed: A2 (#66). */
  hasLan: boolean;
  /** Base phishing wariness 0..1 of the maintainer (PhishingEngine). Consumed: A3 (#67). */
  phishWariness: number;
  /** Front-door auth is deliberately hard (rewards phish/foothold). Consumed: A5 tuning. */
  hardAuth: boolean;
  /** Front-door proxy layer is deliberately hard. Consumed: A5 tuning. */
  hardProxy: boolean;
  /** Access-log notice-speed bias — Watched notices fast. Consumed: A5 tuning. */
  logNoticeBias: number;
  /** What the target pays out; 'info' feeds the Investigation Board (#64). Consumed: A5/#64. */
  yieldType: 'cash' | 'info';
  /** Procgen cash-reward multiplier — Fortress pays more, Legacy (info) less. Consumed: A5. */
  cashMultiplier: number;
}

/** Minimal shape the engine needs — a full WorldServer satisfies it. */
export type ArchetypeInput = Pick<WorldServer, 'type'> & {
  archetype?: ServerArchetype;
};

/**
 * The per-archetype tuning table — the one place to balance personalities.
 * Starting values; the deliberate hand-server assignment and the full balance
 * pass land in A5 (#69). Values whose gates aren't wired yet are inert.
 */
export const ARCHETYPE_PROFILES: Record<ServerArchetype, ArchetypeProfile> = {
  fortress: {
    archetype: 'fortress',
    hasSentinel: true,
    sentinelStartBias: 0,
    hasLan: false,
    phishWariness: 0.35,
    hardAuth: true,
    hardProxy: true,
    logNoticeBias: 0,
    yieldType: 'cash',
    cashMultiplier: 1.4, // high-value: the hard target pays the most
  },
  maze: {
    archetype: 'maze',
    hasSentinel: false,
    sentinelStartBias: 0,
    hasLan: true,
    phishWariness: 0.5,
    hardAuth: false,
    hardProxy: false,
    logNoticeBias: 0,
    yieldType: 'cash',
    cashMultiplier: 1,
  },
  watched: {
    archetype: 'watched',
    hasSentinel: false,
    sentinelStartBias: 0,
    hasLan: false,
    phishWariness: 0.5,
    hardAuth: false,
    hardProxy: false,
    logNoticeBias: 1,
    yieldType: 'cash',
    cashMultiplier: 1,
  },
  legacy: {
    archetype: 'legacy',
    hasSentinel: false,
    sentinelStartBias: 0,
    hasLan: false,
    phishWariness: 0.2,
    hardAuth: false,
    hardProxy: false,
    logNoticeBias: 0,
    yieldType: 'info',
    cashMultiplier: 0.6, // info-yielding: cash is a trickle, the payoff is the lead (#64)
  },
  adaptive: {
    archetype: 'adaptive',
    hasSentinel: true,
    // Boots hot: BASE_CONFIDENCE + this is higher than a Fortress's start, so a
    // low-security Adaptive target still reads you faster than a Fortress.
    sentinelStartBias: 25,
    hasLan: false,
    phishWariness: 0.6,
    hardAuth: false,
    hardProxy: false,
    logNoticeBias: 0,
    yieldType: 'cash',
    cashMultiplier: 1.15, // a hard modern target pays well
  },
};

/**
 * One diegetic recon line per archetype — the legibility surface shown on the
 * target panel before connecting, so the player can plan an approach on purpose
 * instead of discovering the personality by trial and error. Hints at the
 * reward, not the raw stats.
 */
export const ARCHETYPE_RECON: Record<ServerArchetype, string> = {
  fortress: 'hardened front door — phish the maintainer or slip in on a foothold',
  maze: 'thin shell, deep internal network — bring the LAN suite and move fast',
  watched: 'lightly guarded, but it notices — scrub your logs and get out quick',
  legacy: 'old box, low stakes — the payoff is what you read inside',
  adaptive: 'learns your pattern — vary your approach or deploy the AI-Disrupter',
};

/**
 * Default archetype derived from server type when none is explicitly assigned —
 * keeps existing saves and procgen output valid. Deliberate per-landmark
 * overrides land in A5 (#69); this covers the whole world sensibly.
 */
const TYPE_DEFAULT: Record<ServerType, ServerArchetype> = {
  gateway: 'legacy',
  isp: 'legacy',
  academic: 'watched',
  corporate: 'maze',
  bank: 'fortress',
  government: 'fortress',
  darknet: 'legacy',
  cloud: 'adaptive',
  iot: 'maze',
  exchange: 'adaptive',
  mesh: 'maze',
};

export class ArchetypeEngine {
  /**
   * This server's archetype: its explicit assignment, else the default derived
   * from its type. Never throws for an unknown type — falls back to 'legacy'.
   */
  static resolve(server: ArchetypeInput): ServerArchetype {
    return server.archetype ?? TYPE_DEFAULT[server.type] ?? 'legacy';
  }

  /** The full tuning profile for this server's (resolved) archetype. */
  static profileFor(server: ArchetypeInput): ArchetypeProfile {
    return ARCHETYPE_PROFILES[this.resolve(server)];
  }

  /** The diegetic recon line for this target's archetype (target-panel legibility). */
  static reconLine(server: ArchetypeInput): string {
    return ARCHETYPE_RECON[this.resolve(server)];
  }
}
