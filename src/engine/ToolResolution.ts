import type {
  DetectionClass,
  ResolveClass,
  Software,
  SoftwareCategory,
  VersionRole,
} from '../types/player';

/**
 * What a tool's VERSION actually means, per family (Uplink deliberately gave
 * version three different jobs — see game/data/data.cpp + vanbakel.cpp):
 *
 *   gate   — buys REACH. At or below the target level the tool works; above it
 *            fails outright (and wastes the trace exposure of the attempt). You
 *            buy the *ability to touch the target at all*. Timing flat.
 *   speed  — buys TEMPO. Always resolves; progress-per-tick scales with the
 *            over-level margin (model on Decypher `progress += n × version`).
 *            An under-levelled speed tool still resolves, just crawls.
 *   both   — fails below level like a gate AND its over-level margin is its
 *            speed like a speed tool (the Decrypter role).
 *
 * Orthogonal to that, a tool RESOLVES either `guaranteed` (sure, if slow) or as
 * a `gamble` (fast, but only bites a target soft enough for it — Uplink's
 * Dictionary_Hacker). And it carries a `detection` class (loud/quiet) — defined
 * here as the single source of tool metadata, consumed by the trace economy's
 * rotating monitor (#155).
 *
 * This is pure economy math. It changes what a version/hardware MEANS; it never
 * touches how a minigame is played. Consumers (SoftwareStore readouts, OUTCLASS
 * reasoning, minigame tempo inputs, utility-tool effects) read the verdict.
 */

/** Each level of over-level margin adds this much tempo to a speed/both tool. */
const SPEED_PER_MARGIN = 0.35;
/** An under-levelled speed tool still resolves — but never below this crawl. */
const UNDER_SPEED_FLOOR = 0.5;

/** The single tunable source: what a version buys for each tool family. */
export const CATEGORY_META: Record<
  SoftwareCategory,
  { role: VersionRole; resolveClass: ResolveClass; detection: DetectionClass }
> = {
  // Front-door crackers: version = ease/tempo of the minigame. OUTCLASS is the
  // separate skip path, so these are never a hard gate — you can always hand-fly.
  proxy_bypass: { role: 'speed', resolveClass: 'guaranteed', detection: 'quiet' },
  password_cracker: { role: 'speed', resolveClass: 'guaranteed', detection: 'loud' },
  // Utility tools whose effect either lands or doesn't vs a target attribute —
  // reach you buy.
  ai_disrupter: { role: 'gate', resolveClass: 'guaranteed', detection: 'quiet' },
  bank_tool: { role: 'gate', resolveClass: 'guaranteed', detection: 'loud' },
  ip_spoofer: { role: 'gate', resolveClass: 'guaranteed', detection: 'quiet' },
  // LAN suite: reach to open the deeper locks AND version = verb tempo.
  lan: { role: 'both', resolveClass: 'guaranteed', detection: 'loud' },
  // Data movers / background: version = tempo.
  file_copier: { role: 'speed', resolveClass: 'guaranteed', detection: 'loud' },
  log_deleter: { role: 'speed', resolveClass: 'guaranteed', detection: 'quiet' },
  log_forge: { role: 'speed', resolveClass: 'guaranteed', detection: 'quiet' },
  trace_tracker: { role: 'speed', resolveClass: 'guaranteed', detection: 'quiet' },
};

export interface ToolVerdict {
  role: VersionRole;
  resolveClass: ResolveClass;
  detection: DetectionClass;
  /** version − targetLevel. */
  margin: number;
  /** Reach check: a gate/both tool at/above level; a speed tool always passes. */
  passes: boolean;
  /** A gamble tool only bites a soft-enough target; guaranteed always bites. */
  eligible: boolean;
  /** Net: the tool's effect actually lands (passes AND eligible). */
  applies: boolean;
  /** A gate/both tool brought below the target level — reach you didn't buy. */
  underLevelled: boolean;
  /** You attempted and it did not land — the trace exposure was wasted. */
  wastedExposure: boolean;
  /** speed/both tempo multiplier from the margin; 1 for a pure gate. */
  speedFactor: number;
}

export const ToolResolution = {
  CATEGORY_META,

  roleOf(tool: Software): VersionRole {
    return tool.versionRole ?? CATEGORY_META[tool.category].role;
  },
  resolveClassOf(tool: Software): ResolveClass {
    return tool.resolveClass ?? CATEGORY_META[tool.category].resolveClass;
  },
  detectionOf(tool: Software): DetectionClass {
    return tool.detection ?? CATEGORY_META[tool.category].detection;
  },

  /** Does a gate/both tool bring enough reach for this target level? */
  hasReach(tool: Software, targetLevel: number): boolean {
    const role = this.roleOf(tool);
    if (role === 'speed') return true;
    return tool.version >= targetLevel;
  },

  /** A gamble tool only lands on a target soft enough for it; guaranteed always. */
  isEligible(tool: Software, targetLevel: number): boolean {
    if (this.resolveClassOf(tool) === 'guaranteed') return true;
    return targetLevel <= tool.version;
  },

  /**
   * The speed/both tempo multiplier for a given margin. Over-level accelerates
   * (+SPEED_PER_MARGIN per level); under-level still resolves but crawls, never
   * below UNDER_SPEED_FLOOR. A pure gate has no tempo component → 1.
   */
  speedFactor(tool: Software, targetLevel: number): number {
    const role = this.roleOf(tool);
    if (role === 'gate') return 1;
    const margin = tool.version - targetLevel;
    return Math.max(UNDER_SPEED_FLOOR, 1 + margin * SPEED_PER_MARGIN);
  },

  /** Full verdict for a tool brought against a target of the given level. */
  resolve(tool: Software, targetLevel: number): ToolVerdict {
    const role = this.roleOf(tool);
    const margin = tool.version - targetLevel;
    const passes = this.hasReach(tool, targetLevel);
    const eligible = this.isEligible(tool, targetLevel);
    const applies = passes && eligible;
    const isGate = role === 'gate' || role === 'both';
    return {
      role,
      resolveClass: this.resolveClassOf(tool),
      detection: this.detectionOf(tool),
      margin,
      passes,
      eligible,
      applies,
      underLevelled: isGate && margin < 0,
      wastedExposure: !applies,
      speedFactor: this.speedFactor(tool, targetLevel),
    };
  },
} as const;
