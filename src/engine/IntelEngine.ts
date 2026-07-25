import type { Population } from '../types/identity';
import type { CapturedRecord, IntelDossier } from '../types/intel';

/**
 * Captured Intel assembly — pure, no React and no store access, like the other
 * engines. Given the seen set the player has captured and the live identity
 * population, it re-derives a dossier per person, threaded by `identityId`,
 * showing exactly the record kinds seen and the hosts they were seen on.
 *
 * Content is re-derived from the population every render (never a stored
 * snapshot), so a dossier reflects the current world — including the player's
 * own record edits via the mutation overlay. This engine remembers *which*
 * records were seen; `IdentityEngine` supplies *what they say now*.
 */
export const IntelEngine = {
  /**
   * One dossier per identity the player has captured a record of, assembled
   * across the databases they actually visited. Freshest-first (most recently
   * first-seen person on top). Captured records whose identity no longer exists
   * in the population (e.g. a seed change) are dropped rather than crashing.
   */
  dossiersFrom(captured: CapturedRecord[], pop: Population): IntelDossier[] {
    // Group the seen set by identity.
    const byIdentity = new Map<string, CapturedRecord[]>();
    for (const rec of captured) {
      const list = byIdentity.get(rec.identityId);
      if (list) list.push(rec);
      else byIdentity.set(rec.identityId, [rec]);
    }

    const dossiers: IntelDossier[] = [];
    for (const [identityId, recs] of byIdentity) {
      const identity = pop.byId.get(identityId);
      if (!identity) continue; // world moved on — no dossier to build.

      const seenKinds = [...new Set(recs.map((r) => r.kind))];
      const hosts = [...new Set(recs.map((r) => r.serverId))];
      const firstSeen = Math.min(...recs.map((r) => r.tick));

      dossiers.push({
        identity,
        // Only the kinds actually seen are attached — re-derived live so an
        // edited record reads back edited.
        civil: seenKinds.includes('civil') ? pop.civil(identityId) : undefined,
        criminal: seenKinds.includes('criminal') ? pop.criminal(identityId) : undefined,
        academic: seenKinds.includes('academic') ? pop.academic(identityId) : undefined,
        financial: seenKinds.includes('financial') ? pop.financial(identityId) : undefined,
        telecom: seenKinds.includes('telecom') ? pop.telecom(identityId) : undefined,
        seenKinds,
        hosts,
        firstSeen,
      });
    }

    return dossiers.sort((a, b) => b.firstSeen - a.firstSeen);
  },
};
