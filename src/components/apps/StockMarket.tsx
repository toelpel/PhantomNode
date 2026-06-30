import { useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { SoundEngine } from '../../engine/SoundEngine';

export function StockMarket() {
  const stocks = usePlayerStore((s) => s.stocks);
  const buyStock = usePlayerStore((s) => s.buyStock);
  const sellStock = usePlayerStore((s) => s.sellStock);
  const portfolioValue = usePlayerStore((s) => s.portfolioValue);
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

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <div className="border-b border-border pb-2 mb-2">
        <div className="flex items-center justify-between">
          <span className="text-primary tracking-[0.2em]">MARKET TERMINAL</span>
          <span className="text-muted text-[10px]">REALTIME · ¢ ONLY</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="grid grid-cols-[60px_1fr_90px_80px_140px] gap-2 text-[10px] text-muted uppercase tracking-widest border-b border-border pb-1 mb-1">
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
                'grid grid-cols-[60px_1fr_90px_80px_140px] gap-2 items-center py-1 border-b border-border/60',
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
                  className="px-2 py-0.5 border border-border text-muted hover:border-primary hover:text-primary text-[10px] tracking-widest"
                >
                  BUY
                </button>
                <button
                  type="button"
                  onClick={() => handleSell(s.companyId)}
                  disabled={s.sharesOwned <= 0}
                  className="px-2 py-0.5 border border-border text-muted hover:border-danger hover:text-danger disabled:opacity-30 text-[10px] tracking-widest"
                >
                  SELL
                </button>
                <span className="w-10 text-right text-muted tabular-nums">
                  {s.sharesOwned}
                </span>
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
          CASH <span className="text-accent">¢{credits.toLocaleString()}</span>
        </span>
        <span className="italic">cap ¢50,000</span>
      </div>
    </div>
  );
}
