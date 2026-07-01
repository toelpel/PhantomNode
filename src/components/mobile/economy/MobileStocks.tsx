import { useState } from 'react';
import { useGameStore } from '../../../store/gameStore';
import { usePlayerStore } from '../../../store/playerStore';
import { SoundEngine } from '../../../engine/SoundEngine';

/**
 * Mobile-native stock terminal. Same trading actions as the desktop
 * StockMarket (buy/sell/openShort/closeShort) but a card-per-ticker layout so
 * long AND short controls are reachable on a phone — the desktop grid clipped
 * the SHORT/COVER columns off the right edge in portrait.
 */
export function MobileStocks() {
  const stocks = usePlayerStore((s) => s.stocks);
  const buyStock = usePlayerStore((s) => s.buyStock);
  const sellStock = usePlayerStore((s) => s.sellStock);
  const openShort = usePlayerStore((s) => s.openShort);
  const closeShort = usePlayerStore((s) => s.closeShort);
  const portfolioValue = usePlayerStore((s) => s.portfolioValue);
  const shortExposure = usePlayerStore((s) => s.shortExposure);
  const credits = useGameStore((s) => s.credits);
  const addCredits = useGameStore((s) => s.addCredits);
  const deductCredits = useGameStore((s) => s.deductCredits);

  const [flashId, setFlashId] = useState<string | null>(null);
  const flash = (id: string) => {
    setFlashId(id);
    setTimeout(() => setFlashId(null), 200);
  };

  const buy = (id: string) => {
    const stock = stocks.find((s) => s.companyId === id);
    if (!stock) return;
    const cost = Math.round(stock.price);
    if (!deductCredits(cost)) return;
    if (!buyStock(id, 1).ok) {
      addCredits(cost);
      return;
    }
    SoundEngine.uiClick();
    flash(id);
  };
  const sell = (id: string) => {
    const r = sellStock(id, 1);
    if (!r.ok) return;
    addCredits(r.revenue);
    SoundEngine.creditGain();
    flash(id);
  };
  const short = (id: string) => {
    if (!openShort(id, 1).ok) return;
    SoundEngine.uiClick();
    flash(id);
  };
  const cover = (id: string) => {
    const r = closeShort(id, 1);
    if (!r.ok) return;
    if (r.pnl >= 0) {
      addCredits(r.pnl);
      SoundEngine.creditGain();
    } else {
      deductCredits(Math.min(credits, -r.pnl));
      SoundEngine.uiClick();
    }
    flash(id);
  };

  return (
    <div className="h-full flex flex-col font-mono">
      {/* Sticky summary. */}
      <div className="flex-none grid grid-cols-3 gap-px bg-border border-b border-border">
        <Stat label="PORTFOLIO" value={`¢${Math.round(portfolioValue()).toLocaleString()}`} />
        <Stat label="SHORTS" value={`¢${Math.round(shortExposure()).toLocaleString()}`} />
        <Stat label="CASH" value={`¢${credits.toLocaleString()}`} />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 flex flex-col gap-2">
        {stocks.map((s) => {
          const arrow = s.change > 0.05 ? '▲' : s.change < -0.05 ? '▼' : '─';
          const colour =
            s.change > 0.05
              ? 'text-primary'
              : s.change < -0.05
                ? 'text-danger'
                : 'text-muted';
          const shortShares = s.shortShares ?? 0;
          const pnl = Math.round(
            ((s.shortBasis ?? s.price) - s.price) * shortShares,
          );
          return (
            <div
              key={s.companyId}
              className={[
                'border p-3',
                flashId === s.companyId ? 'border-primary' : 'border-border',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="min-w-0">
                  <span className="text-accent type-data font-bold">{s.ticker}</span>
                  <span className="text-muted type-micro ml-2 truncate">{s.name}</span>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-primary type-data tabular-nums">
                    ¢{s.price.toFixed(2)}
                  </div>
                  <div className={`${colour} type-micro tabular-nums`}>
                    {arrow} {Math.abs(s.change).toFixed(2)}%
                  </div>
                </div>
              </div>

              {(s.sharesOwned > 0 || shortShares > 0) && (
                <div className="flex items-center gap-3 mb-2 type-micro">
                  {s.sharesOwned > 0 && (
                    <span className="text-muted">
                      HOLD <span className="text-primary">{s.sharesOwned}</span>
                    </span>
                  )}
                  {shortShares > 0 && (
                    <span className="text-muted">
                      SHORT <span className="text-accent">{shortShares}</span> · P/L{' '}
                      <span className={pnl >= 0 ? 'text-primary' : 'text-danger'}>
                        {pnl >= 0 ? '+' : ''}
                        {pnl}
                      </span>
                    </span>
                  )}
                </div>
              )}

              <div className="grid grid-cols-4 gap-1.5">
                <TradeBtn label="BUY" tone="primary" onClick={() => buy(s.companyId)} />
                <TradeBtn
                  label="SELL"
                  tone="danger"
                  disabled={s.sharesOwned <= 0}
                  onClick={() => sell(s.companyId)}
                />
                <TradeBtn label="SHORT" tone="accent" onClick={() => short(s.companyId)} />
                <TradeBtn
                  label="COVER"
                  tone="primary"
                  disabled={shortShares <= 0}
                  onClick={() => cover(s.companyId)}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex-none px-3 py-2 border-t border-border type-micro text-muted italic text-center leading-snug">
        short a company before you hack it to profit from the crash — trading a
        stock you sabotage draws SEC heat.
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-surface px-2 py-2 text-center">
      <div className="type-micro text-muted tracking-widest">{label}</div>
      <div className="type-data text-accent tabular-nums truncate">{value}</div>
    </div>
  );
}

function TradeBtn({
  label,
  tone,
  disabled = false,
  onClick,
}: {
  label: string;
  tone: 'primary' | 'danger' | 'accent';
  disabled?: boolean;
  onClick: () => void;
}) {
  const active =
    tone === 'danger'
      ? 'active:bg-danger active:text-background active:border-danger'
      : tone === 'accent'
        ? 'active:bg-accent active:text-background active:border-accent'
        : 'active:bg-primary active:text-background active:border-primary';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        'tap h-10 border border-border text-muted type-micro tracking-wider disabled:opacity-30',
        disabled ? '' : active,
      ].join(' ')}
    >
      {label}
    </button>
  );
}
