import { useMemo, useState } from 'react';
import { usePlayerStore } from '../../store/playerStore';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { useUIStore } from '../../store/uiStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { BrokerMarket, activeSpikes } from '../../engine/BrokerMarket';
import { LootForge } from '../../engine/LootForge';
import { CREDENTIAL_ROTATE_TICKS } from '../../engine/PhishingEngine';
import { getServerById } from '../../data/servers';
import { SECTOR_META } from '../../types/sector';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { EmptyState } from '../ui/EmptyState';
import type { AssetKind } from '../../types/loot';

const KIND_LABEL: Record<AssetKind, string> = {
  file: 'FILE',
  record_wipe: 'WIPE',
  evidence: 'PLANT',
  transfer: 'WIRE',
  sabotage: 'SBT',
  trace: 'TRACE',
  cold_dump: 'DUMP',
};

/**
 * Broker resale is a fraction of the raw asset value — freelance stolen data is
 * a trickle of income, deliberately worse than fulfilling a contract. Tunable.
 */
const FREELANCE_RESALE_MULT = 0.6;

/** The three shelves, in the order the Vault stacks them. */
const SHELVES: Array<{
  lane: 'sell' | 'contract' | 'recon';
  label: string;
  hint: string;
}> = [
  {
    lane: 'contract',
    label: 'CONTRACT',
    hint: 'A job is waiting for these — deliver them; selling forfeits the contract.',
  },
  {
    lane: 'recon',
    label: 'RECON',
    hint: 'Tools, not cash — apply/use them (cold dumps, leaked maps, credential dumps).',
  },
  {
    lane: 'sell',
    label: 'STOLEN DATA',
    hint: 'Broker inventory — dump it for credits.',
  },
];
const SHELF_ACCENT: Record<'sell' | 'contract' | 'recon', string> = {
  contract: '#33ff99',
  recon: '#00c8ff',
  sell: '#74857b',
};
const SHELF_EMPTY: Record<'sell' | 'contract' | 'recon', string> = {
  contract: 'nothing a contract wants right now',
  recon: 'no recon tools — grab a leaked map or a dump',
  sell: 'no sellable data',
};

const KIND_COLOR: Record<AssetKind, string> = {
  file: 'text-accent',
  record_wipe: 'text-[#aa88ff]',
  evidence: 'text-[#e0a020]',
  transfer: 'text-primary',
  sabotage: 'text-danger',
  trace: 'text-muted',
  cold_dump: 'text-primary',
};

export function Vault() {
  const vault = usePlayerStore((s) => s.vault);
  const sellAsset = usePlayerStore((s) => s.sellAsset);
  // Aliased off the `use*` prefix so the rules-of-hooks lint doesn't mistake the
  // store action for a React hook when it's called inside handlers.
  const spendAsset = usePlayerStore((s) => s.useAsset);
  const addCredential = usePlayerStore((s) => s.addCredential);
  const applyFoundDump = usePlayerStore((s) => s.applyFoundDump);
  const coldApproach = useUIStore((s) => s.coldApproach);
  const addCredits = useGameStore((s) => s.addCredits);
  const missions = useGameStore((s) => s.missions);
  const tick = useGameStore((s) => s.clock.tick);
  const pushToast = useUIStore((s) => s.pushToast);
  const discoveredServerIds = useNetworkStore((s) => s.discoveredServerIds);
  const discoverServer = useNetworkStore((s) => s.discoverServer);
  const [selectedId, setSelectedId] = useState<string | null>(
    vault[0]?.id ?? null,
  );

  // Compute current broker market + per-asset effective sale.
  const offers = useMemo(() => BrokerMarket.currentOffers(tick), [tick]);

  const effectiveSale = (asset: (typeof vault)[number]) => {
    const server = getServerById(asset.sourceServerId);
    const sector = server?.sector ?? 'core';
    const sectorMult = BrokerMarket.multiplierFor(tick, sector);
    const heatMult = BrokerMarket.heatMultiplier(tick - asset.acquiredTick);
    // The broker lowballs freelance stolen data — resale is a trickle, not a
    // replacement for contracts. (Delivering a payload to its employer pays the
    // full contract reward; dumping it on the desk here does not.)
    return Math.round(
      asset.saleValue * sectorMult * heatMult * FREELANCE_RESALE_MULT,
    );
  };

  const discovered = useMemo(
    () => new Set(discoveredServerIds),
    [discoveredServerIds],
  );

  // Data-as-key: an open contract this asset satisfies — a required-key file, or
  // a record whose identity is the receiver a `trace_transfer` job is chasing.
  // The player should deliver it, not sell it.
  const contractWants = (a: (typeof vault)[number]) =>
    a.sold || a.delivered || a.used
      ? null
      : (missions.find(
          (m) =>
            m.accepted &&
            !m.completed &&
            !m.failed &&
            ((m.requiredKey?.serverId === a.sourceServerId &&
              m.requiredKey?.fileName === a.sourceFileName) ||
              (m.type === 'trace_transfer' &&
                !!a.identityId &&
                m.traceTarget?.receiverId === a.identityId)),
        ) ?? null);
  const keyContractFor = contractWants;

  // Which shelf each asset belongs to (contract > recon > sell), via the pure
  // LootForge classifier. `hasNonCashUse` is structural (ignores spent flags) so
  // a used recon item still reads as recon, not sell.
  const laneOf = (a: (typeof vault)[number]): 'sell' | 'contract' | 'recon' => {
    const server = getServerById(a.sourceServerId);
    const hasNonCashUse =
      a.kind === 'cold_dump' || !!LootForge.structuralUnlock(a, server, discovered);
    return LootForge.assetLane(a, {
      wantedByContract: !!contractWants(a),
      hasNonCashUse,
    });
  };

  // Group + sort each shelf: unresolved before resolved, then freshest first.
  const resolved = (a: (typeof vault)[number]) =>
    !!(a.sold || a.delivered || a.used || a.flooded);
  const shelves = useMemo(() => {
    const g: Record<'sell' | 'contract' | 'recon', typeof vault> = {
      sell: [],
      contract: [],
      recon: [],
    };
    for (const a of vault) g[laneOf(a)].push(a);
    const sort = (list: typeof vault) =>
      [...list].sort(
        (x, y) =>
          Number(resolved(x)) - Number(resolved(y)) ||
          y.acquiredTick - x.acquiredTick,
      );
    return { sell: sort(g.sell), contract: sort(g.contract), recon: sort(g.recon) };
    // laneOf/effectiveSale close over discovered+missions+tick, all in deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vault, missions, discovered, tick]);

  const selected = vault.find((a) => a.id === selectedId) ?? vault[0];
  const selectedKeyContract = selected ? keyContractFor(selected) : null;
  // SELL ALL and its total are scoped to the sell shelf — it can never sweep a
  // contract key or a recon tool.
  const sellables = shelves.sell.filter((a) => !a.sold && !a.delivered);
  const unsoldValue = sellables.reduce((s, a) => s + effectiveSale(a), 0);

  const handleSell = (id: string) => {
    const asset = vault.find((a) => a.id === id);
    if (!asset || asset.sold) return;
    const revenue = effectiveSale(asset);
    const r = sellAsset(id);
    if (!r.ok) return;
    addCredits(revenue);
    SoundEngine.creditGain();
    pushToast({
      kind: 'success',
      title: 'BROKER PAID',
      body: `+¢${revenue.toLocaleString()} for ${asset.filename}`,
      ttl: 3000,
    });
  };

  const handleSellAll = () => {
    let total = 0;
    // Only the sell shelf — never a contract key or a recon tool.
    sellables.forEach((a) => {
      const revenue = effectiveSale(a);
      const r = sellAsset(a.id);
      if (r.ok) total += revenue;
    });
    if (total > 0) {
      addCredits(total);
      SoundEngine.creditGain();
      pushToast({
        kind: 'success',
        title: 'VAULT LIQUIDATED',
        body: `+¢${total.toLocaleString()} to wallet`,
        ttl: 3500,
      });
    }
  };

  // Non-cash use of the selected asset (data as a key), if any. A reveal only
  // matters while its target is still hidden.
  const unlock =
    selected && !selected.sold && !selected.delivered && !selected.used
      ? LootForge.unlockFor(selected, getServerById(selected.sourceServerId), discovered)
      : null;
  const revealTarget =
    unlock?.kind === 'reveal' && unlock.targetId && !discovered.has(unlock.targetId)
      ? getServerById(unlock.targetId)
      : null;
  // A credential dump pre-solves auth on a connected partner (unless you already
  // hold a credential for it).
  const heldCreds = usePlayerStore((s) => s.credentials);
  const credTarget =
    unlock?.kind === 'credential' &&
    unlock.targetId &&
    !heldCreds.some((c) => c.serverId === unlock.targetId)
      ? getServerById(unlock.targetId)
      : null;

  const handleReveal = (id: string, targetId: string, targetName: string) => {
    const r = spendAsset(id);
    if (!r.ok) return;
    discoverServer(targetId);
    SoundEngine.scannerComplete?.();
    pushToast({
      kind: 'success',
      title: 'NODE REVEALED',
      body: `Leaked map exposed ${targetName} on the NetMap.`,
      ttl: 4000,
    });
  };

  const handleApplyDump = (id: string, dumpServerId: string, dumpName: string) => {
    const r = spendAsset(id);
    if (!r.ok) return;
    const took = applyFoundDump(dumpServerId, tick);
    pushToast(
      took
        ? {
            kind: 'success',
            title: 'FULL IMAGE APPLIED',
            body: `A complete offline image of ${dumpName} is ready — [ ENUM ] it on the NetMap, no reconstruction gaps.`,
            ttl: 5000,
          }
        : {
            kind: 'info',
            title: 'ALREADY FULLY IMAGED',
            body: `You already hold a complete image of ${dumpName}.`,
            ttl: 4000,
          },
    );
  };

  const handleBankCred = (id: string, targetId: string, targetName: string) => {
    const r = spendAsset(id);
    if (!r.ok) return;
    // A solid but not-perfect leaked credential; rotates like a phished one (C3).
    addCredential({
      serverId: targetId,
      quality: 0.75,
      assetSourceId: id,
      rotatesAtTick: tick + CREDENTIAL_ROTATE_TICKS,
    });
    pushToast({
      kind: 'success',
      title: 'CREDENTIAL BANKED',
      body: `Leaked login for ${targetName} — its auth phase is pre-solved next breach.`,
      ttl: 4000,
    });
  };

  // One row, rendered under whichever shelf the asset belongs to.
  const renderRow = (a: (typeof vault)[number]) => {
    const server = getServerById(a.sourceServerId);
    const sector = server?.sector ?? 'core';
    const meta = SECTOR_META[sector];
    const eff = effectiveSale(a);
    const hot = eff > a.saleValue;
    const done = a.sold || a.delivered || a.used || a.flooded;
    return (
      <button
        key={a.id}
        type="button"
        onClick={() => {
          SoundEngine.uiClick();
          setSelectedId(a.id);
        }}
        className={[
          'block w-full text-left px-1.5 py-1 mb-0.5 border-l-2 transition-colors',
          a.id === selected?.id
            ? 'border-primary bg-background text-primary'
            : done
              ? 'border-transparent text-muted/60'
              : 'border-accent text-accent hover:text-primary',
        ].join(' ')}
      >
        <div className="flex items-center justify-between gap-1">
          <span className={`text-[9px] tracking-widest ${KIND_COLOR[a.kind]}`}>
            [{KIND_LABEL[a.kind]}]
          </span>
          <span className={`text-[9px] ${hot ? 'text-primary' : 'text-muted'}`}>
            {a.delivered
              ? '· delivered'
              : a.sold
                ? '· sold'
                : a.used
                  ? '· used'
                  : a.flooded
                    ? '· flooded'
                    : `¢${eff}`}
          </span>
        </div>
        <div className="text-[10px] truncate">{a.filename}</div>
        <div className="text-[9px] text-muted truncate flex items-center gap-1">
          <span style={{ color: meta.accent }}>{meta.glyph}</span>
          {a.sourceServerName}
        </div>
      </button>
    );
  };

  // Top 3 hot offers for the broker strip.
  const hotOffers = offers
    .filter((o) => o.multiplier > 1.1)
    .sort((a, b) => b.multiplier - a.multiplier)
    .slice(0, 4);

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      {/* Broker market strip */}
      <div className="border-b border-border pb-1.5 mb-2">
        <AppHeader
          title="Vault"
          meta={`${vault.length} asset${vault.length === 1 ? '' : 's'} held`}
        >
          <HeaderPill tone="muted">BROKER · ROTATES 240t</HeaderPill>
        </AppHeader>
        <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
          {hotOffers.map((o) => {
            const meta = SECTOR_META[o.sector];
            // Look up an active SHARD spike for this sector — if present,
            // render with a live countdown badge so the deadline is *felt*.
            const spike = activeSpikes(tick).find(
              (s) => s.sector === o.sector,
            );
            const urgent = spike && spike.remaining < 100;
            return (
              <span
                key={o.sector}
                className={[
                  'px-1.5 py-0.5 border tracking-widest flex items-center gap-1 tabular-nums',
                  urgent ? 'animate-pulse' : '',
                ].join(' ')}
                style={
                  // HOT (>=1.5x) is the offer worth reorganising a run around,
                  // so it reads as a filled chip; WARM stays outlined. Before,
                  // a x1.60 and a x1.25 had identical visual weight and only
                  // differed in hue.
                  o.multiplier >= 1.5
                    ? {
                        borderColor: meta.accent,
                        background: meta.accent,
                        color: '#07090c',
                        fontWeight: 700,
                      }
                    : { borderColor: meta.accent + '88', color: meta.accent }
                }
              >
                {meta.glyph} {meta.label} ×{o.multiplier.toFixed(2)}
                {spike && (
                  <span
                    className={
                      urgent
                        ? 'text-[#ffaa00] tabular-nums'
                        : 'text-muted tabular-nums'
                    }
                    title="SHARD spike — sell before this hits 0"
                  >
                    · T-{spike.remaining}t
                  </span>
                )}
              </span>
            );
          })}
          <span className="text-muted italic text-[10px] ml-auto">
            hold {'>'} 600 ticks → heat decay
          </span>
        </div>
      </div>

      {vault.length === 0 ? (
        <EmptyState
          glyph="vault"
          title="Vault empty"
          body="Files you copy off a breached host land here. Sell them to the broker, or attach one to an employer's reply."
          action={{ label: 'Pick a contract', app: 'missions' }}
          footnote="Assets held past 600 ticks decay their heat — sometimes worth the wait."
        />
      ) : (
      <div className="flex-1 flex min-h-0">
        <div className="w-[228px] border-r border-border pr-2 flex flex-col">
          <div className="flex-1 overflow-y-auto">
            {SHELVES.map(({ lane, label, hint }) => {
              const list = shelves[lane];
              const total = list
                .filter((a) => lane === 'sell' && !a.sold && !a.delivered)
                .reduce((s, a) => s + effectiveSale(a), 0);
              return (
                <div key={lane} className="mb-3">
                  <div className="flex items-center justify-between border-b border-border pb-0.5 mb-1">
                    <span
                      className="type-micro tracking-[0.22em]"
                      style={{ color: SHELF_ACCENT[lane] }}
                      title={hint}
                    >
                      {label}
                    </span>
                    <span className="type-micro text-muted tabular-nums">
                      {lane === 'sell' && total > 0 ? `¢${total.toLocaleString()} · ` : ''}
                      {list.length}
                    </span>
                  </div>
                  {list.length === 0 ? (
                    <div className="text-[9px] text-muted/60 italic px-1 py-0.5">
                      {SHELF_EMPTY[lane]}
                    </div>
                  ) : (
                    list.map(renderRow)
                  )}
                </div>
              );
            })}
          </div>

          <div className="border-t border-border pt-2 mt-2">
            <button
              type="button"
              onClick={handleSellAll}
              disabled={unsoldValue === 0}
              title="Sells only the STOLEN DATA shelf — never a contract key or recon tool"
              className="w-full px-2 py-1 border border-border text-muted hover:border-accent hover:text-accent disabled:opacity-30 text-[10px] tracking-widest"
            >
              SELL DATA · ¢{unsoldValue.toLocaleString()}
            </button>
          </div>
        </div>

        <div className="flex-1 pl-3 overflow-y-auto flex flex-col">
          {selected ? (
            <>
              <div className="border-b border-border pb-2 mb-2 flex items-center justify-between">
                <div>
                  <div className="text-primary tracking-widest">
                    {selected.filename}
                  </div>
                  <div className="text-[10px] text-muted">
                    acquired tick {selected.acquiredTick} ·{' '}
                    {selected.sourceServerName} · age{' '}
                    {tick - selected.acquiredTick}t
                  </div>
                </div>
                {selected.delivered ? (
                  <span className="px-2 py-0.5 border border-primary text-primary text-[10px] tracking-widest">
                    DELIVERED ✓
                  </span>
                ) : selected.sold ? (
                  <span className="px-2 py-0.5 border border-border text-muted text-[10px] tracking-widest">
                    SOLD
                  </span>
                ) : selected.used ? (
                  <span className="px-2 py-0.5 border border-[#00c8ff] text-accent text-[10px] tracking-widest">
                    USED
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    {selected.kind === 'cold_dump' && selected.dumpServerId && coldApproach && (
                      <button
                        type="button"
                        onClick={() =>
                          handleApplyDump(
                            selected.id,
                            selected.dumpServerId!,
                            selected.dumpServerName ?? selected.dumpServerId!,
                          )
                        }
                        title={`Apply this leaked dump — a complete cold-approach image of ${selected.dumpServerName ?? selected.dumpServerId}, no reconstruction gaps`}
                        className="px-2 py-0.5 border border-primary text-primary hover:bg-primary hover:text-background text-[10px] tracking-widest"
                      >
                        APPLY → FULL IMAGE
                      </button>
                    )}
                    {revealTarget && (
                      <button
                        type="button"
                        onClick={() =>
                          handleReveal(selected.id, revealTarget.id, revealTarget.name)
                        }
                        title={`Leaked map — reveal ${revealTarget.name} on the NetMap (spends this asset)`}
                        className="px-2 py-0.5 border border-primary text-primary hover:bg-primary hover:text-background text-[10px] tracking-widest"
                      >
                        USE → REVEAL
                      </button>
                    )}
                    {credTarget && (
                      <button
                        type="button"
                        onClick={() =>
                          handleBankCred(selected.id, credTarget.id, credTarget.name)
                        }
                        title={`Leaked login — pre-solve ${credTarget.name}'s auth phase (spends this asset)`}
                        className="px-2 py-0.5 border border-primary text-primary hover:bg-primary hover:text-background text-[10px] tracking-widest"
                      >
                        USE → BANK CREDS
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSell(selected.id)}
                      className="px-2 py-0.5 border border-accent text-accent hover:bg-accent hover:text-background text-[10px] tracking-widest"
                    >
                      SELL ¢{effectiveSale(selected).toLocaleString()}
                    </button>
                  </div>
                )}
              </div>
              {revealTarget && (
                <div className="text-[10px] text-primary/70 mb-2">
                  ⌖ leaked map — keep it to reveal{' '}
                  <span className="text-accent">{revealTarget.name}</span>, or sell for
                  cash. Not both.
                </div>
              )}
              {credTarget && (
                <div className="text-[10px] text-primary/70 mb-2">
                  ⌖ credential dump — bank it to pre-solve{' '}
                  <span className="text-accent">{credTarget.name}</span>'s auth, or sell
                  for cash. Not both.
                </div>
              )}
              {selected.kind === 'cold_dump' && !selected.used && (
                <div className="text-[10px] text-primary/70 mb-2">
                  {coldApproach ? (
                    <>
                      ⌖ full-disk dump — apply it for a complete cold-approach image of{' '}
                      <span className="text-accent">
                        {selected.dumpServerName ?? selected.dumpServerId}
                      </span>
                      , deeper than your scanner would reconstruct.
                    </>
                  ) : (
                    <>
                      ⌖ full-disk dump of{' '}
                      <span className="text-accent">
                        {selected.dumpServerName ?? selected.dumpServerId}
                      </span>{' '}
                      — enable the Cold Approach in settings to apply it.
                    </>
                  )}
                </div>
              )}
              {selectedKeyContract && (
                <div className="text-[10px] text-primary mb-2">
                  ⌘ KEY for “{selectedKeyContract.title}” — deliver this file to that
                  contract. Sell it and you forfeit the job.
                </div>
              )}
              <pre className="text-muted whitespace-pre-wrap font-mono text-[11px] leading-relaxed flex-1">
                {selected.contents}
              </pre>
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-border-hot italic type-micro">
              Select an asset to read it.
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
