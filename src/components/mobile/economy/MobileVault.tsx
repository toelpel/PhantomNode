import { useMemo, useState } from 'react';
import { usePlayerStore } from '../../../store/playerStore';
import { useGameStore } from '../../../store/gameStore';
import { useUIStore } from '../../../store/uiStore';
import { SoundEngine } from '../../../engine/SoundEngine';
import { BrokerMarket, activeSpikes } from '../../../engine/BrokerMarket';
import { getServerById } from '../../../data/servers';
import { SECTOR_META } from '../../../types/sector';
import type { AssetKind } from '../../../types/loot';

const KIND_LABEL: Record<AssetKind, string> = {
  file: 'FILE',
  record_wipe: 'WIPE',
  evidence: 'PLANT',
  transfer: 'WIRE',
  sabotage: 'SBT',
  trace: 'TRACE',
  cold_dump: 'DUMP',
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

/**
 * Mobile-native vault. Broker-desk strip + a single-column list that opens each
 * asset full-screen (tap → detail, back to return) instead of the desktop's
 * 210px two-column split, which left the detail pane unreadably narrow on a
 * phone. Same store surface: sellAsset + BrokerMarket pricing.
 */
export function MobileVault() {
  const vault = usePlayerStore((s) => s.vault);
  const sellAsset = usePlayerStore((s) => s.sellAsset);
  const addCredits = useGameStore((s) => s.addCredits);
  const tick = useGameStore((s) => s.clock.tick);
  const pushToast = useUIStore((s) => s.pushToast);
  const [openId, setOpenId] = useState<string | null>(null);

  const effectiveSale = (asset: (typeof vault)[number]) => {
    const server = getServerById(asset.sourceServerId);
    const sector = server?.sector ?? 'core';
    const sectorMult = BrokerMarket.multiplierFor(tick, sector);
    const heatMult = BrokerMarket.heatMultiplier(tick - asset.acquiredTick);
    return Math.round(asset.saleValue * sectorMult * heatMult);
  };

  const unsoldValue = vault
    .filter((a) => !a.sold && !a.delivered)
    .reduce((s, a) => s + effectiveSale(a), 0);

  const sell = (id: string) => {
    const asset = vault.find((a) => a.id === id);
    if (!asset || asset.sold) return;
    const revenue = effectiveSale(asset);
    if (!sellAsset(id).ok) return;
    addCredits(revenue);
    SoundEngine.creditGain();
    pushToast({
      kind: 'success',
      title: 'BROKER PAID',
      body: `+¢${revenue.toLocaleString()} for ${asset.filename}`,
      ttl: 3000,
    });
  };

  const sellAll = () => {
    let total = 0;
    vault
      .filter((a) => !a.sold && !a.delivered)
      .forEach((a) => {
        const revenue = effectiveSale(a);
        if (sellAsset(a.id).ok) total += revenue;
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
    return (
      <div className="h-full flex flex-col font-mono">
        <div className="flex-none flex items-center justify-between px-3 h-9 border-b border-border bg-surface/60">
          <span className="text-primary tracking-[0.2em] type-micro font-bold truncate">
            {open.filename}
          </span>
          <button
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              setOpenId(null);
            }}
            className="tap h-7 px-2 -mr-1 border border-border text-muted type-micro tracking-widest active:text-primary active:border-primary"
          >
            ‹ BACK
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <div className="type-micro text-muted mb-3">
            {KIND_LABEL[open.kind]} · acquired t{open.acquiredTick} ·{' '}
            {open.sourceServerName} · age {tick - open.acquiredTick}t
          </div>
          <pre className="text-text whitespace-pre-wrap font-mono type-body leading-relaxed mb-4">
            {open.contents}
          </pre>
        </div>
        <div className="flex-none p-3 border-t border-border">
          {open.delivered ? (
            <div className="h-12 flex items-center justify-center border border-primary text-primary type-micro tracking-widest">
              DELIVERED ✓
            </div>
          ) : open.sold ? (
            <div className="h-12 flex items-center justify-center border border-border text-muted type-micro tracking-widest">
              SOLD
            </div>
          ) : (
            <button
              type="button"
              onClick={() => sell(open.id)}
              className="tap w-full h-12 border border-accent text-accent type-body tracking-[0.2em] active:bg-accent active:text-background"
            >
              SELL TO BROKER · ¢{effectiveSale(open).toLocaleString()}
            </button>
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
          <span className="text-primary tracking-[0.2em] type-micro font-bold">
            BROKER DESK
          </span>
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
                <span
                  key={o.sector}
                  className={[
                    'px-1.5 py-0.5 border tracking-widest flex items-center gap-1',
                    urgent ? 'animate-pulse' : '',
                  ].join(' ')}
                  style={{ borderColor: meta.accent + '88', color: meta.accent }}
                >
                  {meta.glyph} {meta.label} ×{o.multiplier.toFixed(2)}
                  {spike && (
                    <span className={urgent ? 'text-warn tabular-nums' : 'text-muted tabular-nums'}>
                      · T-{spike.remaining}t
                    </span>
                  )}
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
          vault.map((a) => {
            const server = getServerById(a.sourceServerId);
            const meta = SECTOR_META[server?.sector ?? 'core'];
            const eff = effectiveSale(a);
            const done = a.sold || a.delivered;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  SoundEngine.uiClick();
                  setOpenId(a.id);
                }}
                className={[
                  'tap block w-full text-left px-3 py-3 border-b border-border border-l-2 active:bg-surface',
                  done ? 'border-l-transparent opacity-60' : 'border-l-accent',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className={`type-micro tracking-widest ${KIND_COLOR[a.kind]}`}>
                    [{KIND_LABEL[a.kind]}]
                  </span>
                  <span className={`type-micro ${eff > a.saleValue ? 'text-primary' : 'text-muted'}`}>
                    {a.delivered ? 'delivered' : a.sold ? 'sold' : `¢${eff.toLocaleString()}`}
                  </span>
                </div>
                <div className="type-body text-text truncate">{a.filename}</div>
                <div className="type-micro text-muted truncate flex items-center gap-1">
                  <span style={{ color: meta.accent }}>{meta.glyph}</span>
                  {a.sourceServerName}
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="flex-none p-3 border-t border-border">
        <button
          type="button"
          onClick={sellAll}
          disabled={unsoldValue === 0}
          className="tap w-full h-11 border border-border text-muted type-micro tracking-widest active:border-accent active:text-accent disabled:opacity-30"
        >
          SELL ALL · ¢{unsoldValue.toLocaleString()}
        </button>
      </div>
    </div>
  );
}
