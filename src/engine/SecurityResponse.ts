import type { WorldServer } from '../types/network';
import { SentinelEngine } from './SentinelEngine';

/**
 * Security talks back (#157). When a host refuses an action it should say which
 * defence caught you, not fail silently — an intrusion that answers reads as a
 * place with wardens, where a silent no-op reads as a bug. Pure: pick the most
 * fitting defence for a host and phrase the denial; the AccessTerminal renders
 * it as a toast on the paths that used to just bump the trace and return.
 */

export type RefusalKind = 'wrong-action' | 'wrong-record' | 'blocked';

export interface SecurityRefusal {
  /** The named defence that spoke up. */
  defence: string;
  /** A short, in-fiction denial line. */
  message: string;
}

/** Why-clause per refusal kind. */
const WHY: Record<RefusalKind, string> = {
  'wrong-action': 'unauthorised operation flagged',
  'wrong-record': "that record isn't the one on the warrant",
  blocked: 'access denied',
};

export const SecurityResponse = {
  /**
   * The defence that answers for a host — the loudest one it actually runs, so
   * the same host always speaks with the same voice: an adaptive Sentinel over a
   * firewall over auth over a bare intrusion-detection baseline.
   */
  defenceFor(server: Pick<WorldServer, 'type' | 'proxies' | 'passwordStrength'>): string {
    if (SentinelEngine.hasSentinel(server as WorldServer)) return 'SENTINEL';
    if (server.proxies > 0) return 'FIREWALL';
    if (server.passwordStrength > 0) return 'ACCESS CONTROL';
    return 'INTRUSION DETECTION';
  },

  /** A named refusal for a blocked action on a host. */
  forRefusal(
    server: Pick<WorldServer, 'type' | 'proxies' | 'passwordStrength'>,
    kind: RefusalKind,
  ): SecurityRefusal {
    const defence = this.defenceFor(server);
    return { defence, message: `⚠ ${defence}: ${WHY[kind]}` };
  },
} as const;
