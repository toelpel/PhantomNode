import type { WorldServer } from '../types/network';
import { SentinelEngine } from './SentinelEngine';

/**
 * Recon buys information (Uplink's IP_Probe / Trace_Tracker version tiers). The
 * `scanner` hardware axis already sets how far you can *see*; this adds how much
 * you learn about a target's DEFENCES before you commit — so you arrive with the
 * right loadout instead of discovering the sentinel mid-break. Purely what you
 * can see; no combat or trace effect.
 *
 * A ladder of three tiers over the scanner level, each revealing exactly one
 * more thing than the last:
 *   1 (scanner 1–2) — TYPES: which layers exist (proxy / auth / monitor /
 *                     sentinel), no numbers.
 *   2 (scanner 3)   — LEVELS: the exact proxy count, security tier and auth
 *                     strength behind those types.
 *   3 (scanner 4–5) — LIVE: operational status — is an adaptive Sentinel live,
 *                     is a rotating monitor sweeping — the "bring a disrupter /
 *                     phish the maintainer first" confirmation.
 *
 * Pure: (server, scannerLevel) → a plain intel object the NetMap panel renders.
 */

export type ReconTier = 0 | 1 | 2 | 3;

export interface DefenceRecon {
  tier: ReconTier;
  /** tier ≥ 1 — which defence layers the host runs (booleans, no numbers). */
  types?: { proxy: boolean; auth: boolean; monitor: boolean; sentinel: boolean };
  /** tier ≥ 2 — the exact strength behind those layers. */
  levels?: { proxies: number; security: number; auth: number };
  /** tier ≥ 3 — live operational status you'd want before committing. */
  live?: { sentinel: boolean; monitor: boolean };
}

export class ReconEngine {
  /** Scanner level → recon tier. L0 sees nothing extra; L4+ sees everything. */
  static tierForScanner(scannerLevel: number): ReconTier {
    const l = Math.max(0, Math.floor(scannerLevel));
    if (l <= 0) return 0;
    if (l <= 2) return 1;
    if (l === 3) return 2;
    return 3;
  }

  /** The defence intel visible for a target at a given scanner level. */
  static reconFor(server: WorldServer, scannerLevel: number): DefenceRecon {
    const tier = this.tierForScanner(scannerLevel);
    // A rotating monitor sweeps every hacked host's screens (see MonitorEngine),
    // so its presence is universal; the tier-3 reveal is that you now KNOW it.
    const hasSentinel = SentinelEngine.hasSentinel(server);
    return {
      tier,
      types:
        tier >= 1
          ? {
              proxy: server.proxies > 0,
              auth: server.passwordStrength > 0,
              monitor: true,
              sentinel: hasSentinel,
            }
          : undefined,
      levels:
        tier >= 2
          ? {
              proxies: server.proxies,
              security: server.securityLevel,
              auth: server.passwordStrength,
            }
          : undefined,
      live: tier >= 3 ? { sentinel: hasSentinel, monitor: true } : undefined,
    };
  }
}
