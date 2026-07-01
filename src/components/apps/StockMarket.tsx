import { useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { SoundEngine } from '../../engine/SoundEngine';

export function StockMarket() {
  const stocks = usePlayerStore((s) => s.stocks);
  const buyStock = usePlayerStore((s) => s.buyStock);
  const sellStock = usePlayerStore((s) => s.sellStock);
  const portfolioValue = usePlayerStore((s) => s.portfolioValue);
  const shortExposure = usePlayerStore((s) => s.shortExposure);
  const credits = useGameStore((s) => s.credits);
  const addCredits = useGameStore((s) => s.addCredits);
  const deductCredits = useGameStore((s) => s.deductCredits);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleBuy = (companyId: string) => {
    const stock = stocks.find((s) => s.companyId === companyId);
    if (!stock) return;
    const cost = Math.round(stock.price);
    if (!deductCredits(cost)) return;
    const r = buyStock(companyId, 1);
    if (!r.ok) {
      addCredits(cost);
      return;
    }
    SoundEngine.uiClick();
    setBusyId(companyId);
    setTimeout(() => setBusyId(null), 200);
  };

  const handleSell = (companyId: string) => {
    const r = sellStock(companyId, 1);
    if (!r.ok) return;
    addCredits(r.revenue);
    SoundEngine.creditGain();
    setBusyId(companyId);
    setTimeout(() => setBusyId(null), 200);
  };

  const openShort = usePlayerStore((s) => s.openShort);
  const closeShort = usePlayerStore((s) => s.closeShort);

  const handleShort = (companyId: string) => {
    const r = openShort(companyId, 1);
    if (!r.ok) return;
    SoundEngine.uiClick();
    setBusyId(companyId);
    setTimeout(() => setBusyId(null), 200);
  };

  const handleCover = (companyId: string) => {
    const r = closeShort(companyId, 1);
    if (!r.ok) return;
    if (r.pnl >= 0) {
      addCredits(r.pnl);
      SoundEngine.creditGain();
    } else {
      deductCredits(Math.min(credits, -r.pnl));
      SoundEngine.uiClick();
    }
    setBusyId(companyId);
    setTimeout(() => setBusyId(null), 200);
  };

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <div className="border-b border-border pb-2 mb-2">
        <div className="flex items-center justify-between">
          <span className="text-primary tracking-[0.2em]">MARKET TERMINAL</span>
          <span className="text-muted text-[10px]">REALTIME · ¢ ONLY</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="grid grid-cols-[60px_1fr_84px_64px_230px] gap-2 text-[10px] text-muted uppercase tracking-widest border-b border-border pb-1 mb-1">
          <span>Ticker</span>
          <span>Company</span>
          <span className="text-right">Price</span>
          <span className="text-right">Δ</span>
          <span className="text-right">Action</span>
        </div>
        {stocks.map((s) => {
          const arrow = s.change > 0.05 ? '▲' : s.change < -0.05 ? '▼' : '─';
          const colour =
            s.change > 0.05
              ? 'text-primary'
              : s.change < -0.05
                ? 'text-danger'
                : 'text-muted';
          const busy = busyId === s.companyId;
          return (
            <div
              key={s.companyId}
              className={[
                'grid grid-cols-[60px_1fr_84px_64px_230px] gap-2 items-center py-1 border-b border-border/60',
                busy ? 'bg-background' : '',
              ].join(' ')}
            >
              <span className="text-accent">{s.ticker}</span>
              <span className="text-primary truncate">{s.name}</span>
              <span className="text-primary tabular-nums text-right">
                ¢{s.price.toFixed(2)}
              </span>
              <span className={`${colour} tabular-nums text-right`}>
                {arrow} {Math.abs(s.change).toFixed(2)}%
              </span>
              <span className="flex items-center justify-end gap-1">
                <button
                  type="button"
                  onClick={() => handleBuy(s.companyId)}
                  className="px-1.5 py-0.5 border border-border text-muted hover:border-primary hover:text-primary text-[10px] tracking-wider"
                >
                  BUY
                </button>
                <button
                  type="button"
                  onClick={() => handleSell(s.companyId)}
                  disabled={s.sharesOwned <= 0}
                  className="px-1.5 py-0.5 border border-border text-muted hover:border-danger hover:text-danger disabled:opacity-30 text-[10px] tracking-wider"
                >
                  SELL
                </button>
                <span className="w-6 text-right text-muted tabular-nums" title="shares held">
                  {s.sharesOwned}
                </span>
                <button
                  type="button"
                  onClick={() => handleShort(s.companyId)}
                  title="bet the price falls — e.g. before you hack this company"
                  className="px-1.5 py-0.5 border border-border text-muted hover:border-accent hover:text-accent text-[10px] tracking-wider"
                >
                  SHORT
                </button>
                <button
                  type="button"
                  onClick={() => handleCover(s.companyId)}
                  disabled={(s.shortShares ?? 0) <= 0}
                  className="px-1.5 py-0.5 border border-border text-muted hover:border-primary hover:text-primary disabled:opacity-30 text-[10px] tracking-wider"
                >
                  COVER
                </button>
                {(s.shortShares ?? 0) > 0 ? (
                  (() => {
                    const pnl = Math.round(
                      ((s.shortBasis ?? s.price) - s.price) * (s.shortShares ?? 0),
                    );
                    return (
                      <span
                        className={`w-16 text-right tabular-nums ${pnl >= 0 ? 'text-primary' : 'text-danger'}`}
                        title={`short ${s.shortShares} @ ¢${(s.shortBasis ?? 0).toFixed(2)} · unrealised P/L`}
                      >
                        S{s.shortShares} {pnl >= 0 ? '+' : ''}
                        {pnl}
                      </span>
                    );
                  })()
                ) : (
                  <span className="w-16" />
                )}
              </span>
            </div>
          );
        })}
      </div>

      <div className="border-t border-border pt-2 mt-2 flex items-center justify-between text-[10px] text-muted">
        <span>
          PORTFOLIO{' '}
          <span className="text-accent">¢{portfolioValue().toFixed(2)}</span>
        </span>
        <span>
          SHORTS{' '}
          <span className="text-accent">¢{shortExposure().toFixed(0)}</span>
        </span>
        <span>
          CASH <span className="text-accent">¢{credits.toLocaleString()}</span>
        </span>
      </div>
      <div className="text-[9px] text-muted/70 italic mt-1 text-center">
        short a company before you hack it to profit from the crash — but
        trading a stock you sabotage draws SEC heat.
      </div>
    </div>
  );
}
