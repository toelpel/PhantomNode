import { useMemo, useState } from 'react';
import { usePlayerStore } from '../../../store/playerStore';
import { useGameStore } from '../../../store/gameStore';
import { useNetworkStore } from '../../../store/networkStore';
import { useUIStore } from '../../../store/uiStore';
import { SoundEngine } from '../../../engine/SoundEngine';
import { BrokerMarket, activeSpikes } from '../../../engine/BrokerMarket';
import { LootForge } from '../../../engine/LootForge';
import { CREDENTIAL_ROTATE_TICKS } from '../../../engine/PhishingEngine';
import { getServerById } from '../../../data/servers';
import { SECTOR_META } from '../../../types/sector';
import {
  contractWantsAsset,
  shelveVault,
  type VaultLane,
} from '../../apps/vaultLanes';
import type { AssetKind } from '../../../types/loot';

const KIND_LABEL: Record<AssetKind, string> = {
  file: 'FILE',
  record_wipe: 'WIPE',
  evidence: 'PLANT',
  transfer: 'WIRE',
  sabotage: 'SBT',
  trace: 'TRACE',
  cold_dump: 'DUMP',
  code_card: 'CARD',
};
const KIND_COLOR: Record<AssetKind, string> = {
  file: 'text-accent',
  record_wipe: 'text-[#aa88ff]',
  evidence: 'text-vance',
  transfer: 'text-primary',
  sabotage: 'text-danger',
  trace: 'text-muted',
  cold_dump: 'text-primary',
  code_card: 'text-vance',
};

const SHELVES: Array<{ lane: VaultLane; label: string }> = [
  { lane: 'contract', label: 'CONTRACT' },
  { lane: 'recon', label: 'RECON' },
  { lane: 'sell', label: 'STOLEN DATA' },
];
const SHELF_ACCENT: Record<VaultLane, string> = {
  contract: 'rgb(var(--color-primary))',
  recon: 'rgb(var(--color-accent))',
  sell: 'rgb(var(--color-muted))',
};

/**
 * Mobile-native vault, at full parity with the desktop one: the same three
 * shelves (via the shared `vaultLanes` classifier), the same resale price (via
 * the shared `BrokerMarket.resaleValue`, fixing the old higher-price divergence)
 * and every action reachable — sell, apply-dump, reveal, bank-credential — where
 * before a grabbed dump or leaked map was stuck sell-only.
 */
export function MobileVault() {
  const vault = usePlayerStore((s) => s.vault);
  const sellAsset = usePlayerStore((s) => s.sellAsset);
  const spendAsset = usePlayerStore((s) => s.useAsset);
  const addCredential = usePlayerStore((s) => s.addCredential);
  const applyFoundDump = usePlayerStore((s) => s.applyFoundDump);
  const heldCreds = usePlayerStore((s) => s.credentials);
  const coldApproach = useUIStore((s) => s.coldApproach);
  const addCredits = useGameStore((s) => s.addCredits);
  const missions = useGameStore((s) => s.missions);
  const tick = useGameStore((s) => s.clock.tick);
  const pushToast = useUIStore((s) => s.pushToast);
  const discoveredServerIds = useNetworkStore((s) => s.discoveredServerIds);
  const discoverServer = useNetworkStore((s) => s.discoverServer);
  const [openId, setOpenId] = useState<string | null>(null);

  const discovered = useMemo(() => new Set(discoveredServerIds), [discoveredServerIds]);

  // One shared price — no more mobile-quotes-higher divergence.
  const effectiveSale = (asset: (typeof vault)[number]) =>
    BrokerMarket.resaleValue(
      asset.saleValue,
      getServerById(asset.sourceServerId)?.sector ?? 'core',
      asset.acquiredTick,
      tick,
    );

  const shelves = useMemo(
    () => shelveVault(vault, { missions, discovered }),
    [vault, missions, discovered],
  );
  const sellables = shelves.sell.filter((a) => !a.sold && !a.delivered);
  const unsoldValue = sellables.reduce((s, a) => s + effectiveSale(a), 0);

  const sell = (id: string) => {
    const asset = vault.find((a) => a.id === id);
    if (!asset || asset.sold) return;
    const revenue = effectiveSale(asset);
    if (!sellAsset(id).ok) return;
    addCredits(revenue);
    SoundEngine.creditGain();
    pushToast({ kind: 'success', title: 'BROKER PAID', body: `+¢${revenue.toLocaleString()} for ${asset.filename}`, ttl: 3000 });
  };

  const sellAll = () => {
    let total = 0;
    sellables.forEach((a) => {
      const revenue = effectiveSale(a);
      if (sellAsset(a.id).ok) total += revenue;
    });
    if (total > 0) {
      addCredits(total);
      SoundEngine.creditGain();
      pushToast({ kind: 'success', title: 'VAULT LIQUIDATED', body: `+¢${total.toLocaleString()} to wallet`, ttl: 3500 });
    }
  };

  const applyDump = (id: string, dumpServerId: string, dumpName: string) => {
    if (!spendAsset(id).ok) return;
    const took = applyFoundDump(dumpServerId, tick);
    pushToast(
      took
        ? { kind: 'success', title: 'FULL IMAGE APPLIED', body: `A complete offline image of ${dumpName} is ready — [ ENUM ] it on the NetMap.`, ttl: 5000 }
        : { kind: 'info', title: 'ALREADY FULLY IMAGED', body: `You already hold a complete image of ${dumpName}.`, ttl: 4000 },
    );
    setOpenId(null);
  };
  const reveal = (id: string, targetId: string, targetName: string) => {
    if (!spendAsset(id).ok) return;
    discoverServer(targetId);
    SoundEngine.scannerComplete?.();
    pushToast({ kind: 'success', title: 'NODE REVEALED', body: `Leaked map exposed ${targetName} on the NetMap.`, ttl: 4000 });
    setOpenId(null);
  };
  const bankCred = (id: string, targetId: string, targetName: string) => {
    if (!spendAsset(id).ok) return;
    addCredential({ serverId: targetId, quality: 0.75, assetSourceId: id, rotatesAtTick: tick + CREDENTIAL_ROTATE_TICKS });
    pushToast({ kind: 'success', title: 'CREDENTIAL BANKED', body: `Leaked login for ${targetName} — its auth phase is pre-solved next breach.`, ttl: 4000 });
    setOpenId(null);
  };

  const hotOffers = useMemo(
    () =>
      BrokerMarket.currentOffers(tick)
        .filter((o) => o.multiplier > 1.1)
        .sort((a, b) => b.multiplier - a.multiplier)
        .slice(0, 4),
    [tick],
  );

  const open = openId ? vault.find((a) => a.id === openId) : null;

  // ── Asset detail ────────────────────────────────────────────────────────────
  if (open) {
    const server = getServerById(open.sourceServerId);
    const keyContract = contractWantsAsset(open, missions);
    const done = open.sold || open.delivered || open.used || open.flooded;
    // Non-cash uses, mirroring desktop.
    const unlock =
      !done ? LootForge.unlockFor(open, server, discovered) : null;
    const revealTarget =
      unlock?.kind === 'reveal' && unlock.targetId && !discovered.has(unlock.targetId)
        ? getServerById(unlock.targetId)
        : null;
    const credTarget =
      unlock?.kind === 'credential' &&
      unlock.targetId &&
      !heldCreds.some((c) => c.serverId === unlock.targetId)
        ? getServerById(unlock.targetId)
        : null;
    const canApplyDump = open.kind === 'cold_dump' && open.dumpServerId && coldApproach && !open.used;

    return (
      <div className="h-full flex flex-col font-mono">
        <div className="flex-none flex items-center justify-between px-3 h-9 border-b border-border bg-surface/60">
          <span className="text-primary tracking-[0.2em] type-micro font-bold truncate">
            {open.filename}
          </span>
          <button
            type="button"
            onClick={() => { SoundEngine.uiClick(); setOpenId(null); }}
            className="tap h-7 px-2 -mr-1 border border-border text-muted type-micro tracking-widest active:text-primary active:border-primary"
          >
            ‹ BACK
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <div className="type-micro text-muted mb-3">
            {KIND_LABEL[open.kind]} · acquired t{open.acquiredTick} · {open.sourceServerName} · age {tick - open.acquiredTick}t
          </div>
          {keyContract && (
            <div className="type-micro text-primary mb-3 border border-primary/40 p-2">
              ⌘ KEY for “{keyContract.title}” — deliver this to that contract. Sell it and you forfeit the job.
            </div>
          )}
          {revealTarget && (
            <div className="type-micro text-primary/70 mb-3">
              ⌖ leaked map — keep it to reveal <span className="text-accent">{revealTarget.name}</span>, or sell. Not both.
            </div>
          )}
          {credTarget && (
            <div className="type-micro text-primary/70 mb-3">
              ⌖ credential dump — bank it to pre-solve <span className="text-accent">{credTarget.name}</span>'s auth, or sell. Not both.
            </div>
          )}
          {open.kind === 'cold_dump' && !open.used && (
            <div className="type-micro text-primary/70 mb-3">
              {coldApproach
                ? <>⌖ full-disk dump — apply it for a complete cold-approach image of <span className="text-accent">{open.dumpServerName ?? open.dumpServerId}</span>.</>
                : <>⌖ full-disk dump of <span className="text-accent">{open.dumpServerName ?? open.dumpServerId}</span> — enable the Cold Approach in settings to apply it.</>}
            </div>
          )}
          <pre className="text-text whitespace-pre-wrap font-mono type-body leading-relaxed mb-4">
            {open.contents}
          </pre>
        </div>
        <div className="flex-none p-3 border-t border-border space-y-2">
          {open.delivered ? (
            <div className="h-12 flex items-center justify-center border border-primary text-primary type-micro tracking-widest">DELIVERED ✓</div>
          ) : open.sold ? (
            <div className="h-12 flex items-center justify-center border border-border text-muted type-micro tracking-widest">SOLD</div>
          ) : open.used ? (
            <div className="h-12 flex items-center justify-center border border-accent text-accent type-micro tracking-widest">USED</div>
          ) : (
            <>
              {canApplyDump && (
                <button type="button" onClick={() => applyDump(open.id, open.dumpServerId!, open.dumpServerName ?? open.dumpServerId!)}
                  className="tap w-full h-12 border border-primary text-primary type-body tracking-[0.2em] active:bg-primary active:text-background">
                  APPLY → FULL IMAGE
                </button>
              )}
              {revealTarget && (
                <button type="button" onClick={() => reveal(open.id, revealTarget.id, revealTarget.name)}
                  className="tap w-full h-12 border border-primary text-primary type-body tracking-[0.2em] active:bg-primary active:text-background">
                  USE → REVEAL
                </button>
              )}
              {credTarget && (
                <button type="button" onClick={() => bankCred(open.id, credTarget.id, credTarget.name)}
                  className="tap w-full h-12 border border-primary text-primary type-body tracking-[0.2em] active:bg-primary active:text-background">
                  USE → BANK CREDS
                </button>
              )}
              <button type="button" onClick={() => sell(open.id)}
                className="tap w-full h-12 border border-accent text-accent type-body tracking-[0.2em] active:bg-accent active:text-background">
                SELL TO BROKER · ¢{effectiveSale(open).toLocaleString()}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // ── List ────────────────────────────────────────────────────────────────────
  return (
    <div className="h-full flex flex-col font-mono">
      {/* Broker desk strip. */}
      <div className="flex-none border-b border-border p-2.5">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-primary tracking-[0.2em] type-micro font-bold">BROKER DESK</span>
          <span className="text-muted type-micro">rotation · 240t</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap type-micro">
          {hotOffers.length === 0 ? (
            <span className="text-muted italic">no hot demand right now</span>
          ) : (
            hotOffers.map((o) => {
              const meta = SECTOR_META[o.sector];
              const spike = activeSpikes(tick).find((s) => s.sector === o.sector);
              const urgent = spike && spike.remaining < 100;
              return (
                <span key={o.sector} className={['px-1.5 py-0.5 border tracking-widest flex items-center gap-1', urgent ? 'animate-pulse' : ''].join(' ')}
                  style={{ borderColor: meta.accent + '88', color: meta.accent }}>
                  {meta.glyph} {meta.label} ×{o.multiplier.toFixed(2)}
                  {spike && (<span className={urgent ? 'text-warn tabular-nums' : 'text-muted tabular-nums'}>· T-{spike.remaining}t</span>)}
                </span>
              );
            })
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {vault.length === 0 ? (
          <div className="text-muted italic type-body p-6 text-center">
            Vault empty. Steal something.
          </div>
        ) : (
          SHELVES.map(({ lane, label }) => {
            const list = shelves[lane];
            if (list.length === 0) return null;
            const total = lane === 'sell' ? unsoldValue : 0;
            return (
              <div key={lane}>
                <div className="flex items-center justify-between px-3 py-1 border-b border-border bg-surface/40">
                  <span className="type-micro tracking-[0.22em]" style={{ color: SHELF_ACCENT[lane] }}>{label}</span>
                  <span className="type-micro text-muted tabular-nums">
                    {lane === 'sell' && total > 0 ? `¢${total.toLocaleString()} · ` : ''}{list.length}
                  </span>
                </div>
                {list.map((a) => {
                  const meta = SECTOR_META[getServerById(a.sourceServerId)?.sector ?? 'core'];
                  const eff = effectiveSale(a);
                  const done = a.sold || a.delivered || a.used || a.flooded;
                  return (
                    <button key={a.id} type="button"
                      onClick={() => { SoundEngine.uiClick(); setOpenId(a.id); }}
                      className={['tap block w-full text-left px-3 py-3 border-b border-border border-l-2 active:bg-surface', done ? 'border-l-transparent opacity-60' : 'border-l-accent'].join(' ')}>
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className={`type-micro tracking-widest ${KIND_COLOR[a.kind]}`}>[{KIND_LABEL[a.kind]}]</span>
                        <span className={`type-micro ${eff > a.saleValue ? 'text-primary' : 'text-muted'}`}>
                          {a.delivered ? 'delivered' : a.sold ? 'sold' : a.used ? 'used' : a.flooded ? 'flooded' : `¢${eff.toLocaleString()}`}
                        </span>
                      </div>
                      <div className="type-body text-text truncate">{a.filename}</div>
                      <div className="type-micro text-muted truncate flex items-center gap-1">
                        <span style={{ color: meta.accent }}>{meta.glyph}</span>
                        {a.sourceServerName}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })
        )}
      </div>

      <div className="flex-none p-3 border-t border-border">
        <button type="button" onClick={sellAll} disabled={unsoldValue === 0}
          className="tap w-full h-11 border border-border text-muted type-micro tracking-widest active:border-accent active:text-accent disabled:opacity-30">
          SELL DATA · ¢{unsoldValue.toLocaleString()}
        </button>
      </div>
    </div>
  );
}
