import { LootForge } from '../../engine/LootForge';
import { getServerById } from '../../data/servers';
import type { StolenAsset } from '../../types/loot';
import type { Mission } from '../../types/game';

export type VaultLane = 'sell' | 'contract' | 'recon';

/**
 * The open contract this asset satisfies, if any — a required-key file, or a
 * record whose identity is the receiver a `trace_transfer` job is chasing. Both
 * Vault surfaces (desktop + mobile) route through this so "keep, don't sell"
 * means the same thing on every screen.
 */
export function contractWantsAsset(
  asset: StolenAsset,
  missions: Mission[],
): Mission | null {
  if (asset.sold || asset.delivered || asset.used) return null;
  return (
    missions.find(
      (m) =>
        m.accepted &&
        !m.completed &&
        !m.failed &&
        ((m.requiredKey?.serverId === asset.sourceServerId &&
          m.requiredKey?.fileName === asset.sourceFileName) ||
          (m.type === 'trace_transfer' &&
            !!asset.identityId &&
            m.traceTarget?.receiverId === asset.identityId)),
    ) ?? null
  );
}

/** Which shelf an asset belongs to. Shared by desktop + mobile Vault. */
export function laneForAsset(
  asset: StolenAsset,
  ctx: { missions: Mission[]; discovered: Set<string> },
): VaultLane {
  const server = getServerById(asset.sourceServerId);
  const hasNonCashUse =
    asset.kind === 'cold_dump' ||
    // A code card is a tool you carry to a door, never sell-fodder.
    asset.kind === 'code_card' ||
    !!LootForge.structuralUnlock(asset, server, ctx.discovered);
  return LootForge.assetLane(asset, {
    wantedByContract: !!contractWantsAsset(asset, ctx.missions),
    hasNonCashUse,
  });
}

/** Group + sort a vault into the three shelves (unresolved first, freshest first). */
export function shelveVault(
  vault: StolenAsset[],
  ctx: { missions: Mission[]; discovered: Set<string> },
): Record<VaultLane, StolenAsset[]> {
  const g: Record<VaultLane, StolenAsset[]> = { sell: [], contract: [], recon: [] };
  for (const a of vault) g[laneForAsset(a, ctx)].push(a);
  const resolved = (a: StolenAsset) => !!(a.sold || a.delivered || a.used || a.flooded);
  const sort = (list: StolenAsset[]) =>
    [...list].sort(
      (x, y) => Number(resolved(x)) - Number(resolved(y)) || y.acquiredTick - x.acquiredTick,
    );
  return { sell: sort(g.sell), contract: sort(g.contract), recon: sort(g.recon) };
}
