import { useState } from 'react';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { SoundEngine } from '../../engine/SoundEngine';

/**
 * Sparkline — the trend, drawn.
 *
 * The terminal used to be six rows of bare numbers, which made the core
 * decision it exists for ("is this company sliding, and should I short it
 * before I hack it?") invisible. The trail is normalised to its own min/max so
 * a ¢33 stock and a ¢220 stock are equally readable, and tinted by net
 * direction over the window rather than by the last tick's noise.
 */
function Sparkline({
  points,
  width = 92,
  height = 20,
}: {
  points: number[];
  width?: number;
  height?: number;
}) {
  if (points.length < 2) {
    return (
      <svg width={width} height={height} aria-hidden>
        <line
          x1="0"
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="rgb(var(--color-border))"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
      </svg>
    );
  }

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  // 1px inset top and bottom so the extremes aren't clipped by the viewBox.
  const y = (v: number) => height - 1 - ((v - min) / span) * (height - 2);
  const x = (i: number) => (i / (points.length - 1)) * width;

  const path = points.map((p, i) => `${x(i)},${y(p)}`).join(' ');
  const rising = points[points.length - 1] >= points[0];
  const stroke = rising ? 'rgb(var(--color-primary))' : 'rgb(var(--color-danger))';
  const lastX = x(points.length - 1);
  const lastY = y(points[points.length - 1]);

  return (
    <svg width={width} height={height} aria-hidden className="block">
      {/* Baseline at the opening price — makes "above/below where it started"
          readable without any axis labels. */}
      <line
        x1="0"
        y1={y(points[0])}
        x2={width}
        y2={y(points[0])}
        stroke="rgb(var(--color-border))"
        strokeWidth="1"
        strokeDasharray="1 4"
      />
      <polyline
        points={path}
        fill="none"
        stroke={stroke}
        strokeWidth="1.25"
        strokeLinejoin="miter"
        strokeLinecap="square"
      />
      {/* Live head — a hard 3px block, the same square grammar as the icons. */}
      <rect
        x={lastX - 1.5}
        y={lastY - 1.5}
        width="3"
        height="3"
        fill={stroke}
      />
    </svg>
  );
}

/** Shared action-button shape so the four verbs read as one control group. */
function Action({
  label,
  tone,
  title,
  disabled,
  onClick,
}: {
  label: string;
  tone: 'buy' | 'sell' | 'short' | 'cover';
  title: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  // Semantic colour: going long is green, dumping is warm, betting against is
  // the danger hue, closing that bet is cyan. Four identical grey boxes gave
  // the player no way to tell a safe click from a risky one.
  const tones: Record<typeof tone, string> = {
    buy: 'border-primary-dim text-primary hover:bg-primary hover:text-background',
    sell: 'border-trace-warm/60 text-trace-warm hover:bg-trace-warm hover:text-background',
    short: 'border-danger/60 text-danger hover:bg-danger hover:text-background',
    cover: 'border-accent/60 text-accent hover:bg-accent hover:text-background',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={[
        'px-1.5 h-[19px] border text-[10px] tracking-wider transition-colors',
        'disabled:opacity-25 disabled:pointer-events-none',
        tones[tone],
      ].join(' ')}
    >
      {label}
    </button>
  );
}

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

  const flash = (companyId: string) => {
    setBusyId(companyId);
    setTimeout(() => setBusyId(null), 200);
  };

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
    flash(companyId);
  };

  const handleSell = (companyId: string) => {
    const r = sellStock(companyId, 1);
    if (!r.ok) return;
    addCredits(r.revenue);
    SoundEngine.creditGain();
    flash(companyId);
  };

  const openShort = usePlayerStore((s) => s.openShort);
  const closeShort = usePlayerStore((s) => s.closeShort);

  const handleShort = (companyId: string) => {
    const r = openShort(companyId, 1);
    if (!r.ok) return;
    SoundEngine.uiClick();
    flash(companyId);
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
    flash(companyId);
  };

  // ticker | company | trend | price | Δ | position | actions
  const COLS =
    'grid-cols-[58px_minmax(90px,1fr)_96px_78px_72px_78px_auto]';

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <AppHeader title="Market Terminal">
        <HeaderPill tone="muted">REALTIME · ¢ ONLY</HeaderPill>
      </AppHeader>

      <div className="flex-1 overflow-y-auto overflow-x-auto">
        <div
          className={`grid ${COLS} gap-2 type-micro text-muted uppercase tracking-[0.14em] border-b border-border pb-1 mb-1 min-w-[560px]`}
        >
          <span>Ticker</span>
          <span>Company</span>
          <span>Trend</span>
          <span className="text-right">Price</span>
          <span className="text-right">Δ</span>
          <span className="text-right">Position</span>
          <span className="text-right pr-1">Action</span>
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
          const shortShares = s.shortShares ?? 0;
          const pnl = Math.round(
            ((s.shortBasis ?? s.price) - s.price) * shortShares,
          );
          return (
            <div
              key={s.companyId}
              className={[
                `grid ${COLS} gap-2 items-center py-1 border-b border-border/50 min-w-[560px] transition-colors`,
                busy ? 'bg-primary-ghost/25' : 'hover:bg-surface-raised/60',
              ].join(' ')}
            >
              <span className="text-accent font-semibold tracking-wider">
                {s.ticker}
              </span>
              <span className="text-text truncate" title={s.name}>
                {s.name}
              </span>
              <Sparkline points={s.history ?? []} />
              <span className="text-text tabular-nums text-right">
                ¢{s.price.toFixed(2)}
              </span>
              <span className={`${colour} tabular-nums text-right`}>
                {arrow} {Math.abs(s.change).toFixed(2)}%
              </span>

              {/* Position column — holdings and the live short P/L, together,
                  instead of scattered through the action row. */}
              <span className="text-right tabular-nums type-micro leading-tight">
                {s.sharesOwned > 0 && (
                  <span className="text-primary block">
                    ×{s.sharesOwned}
                  </span>
                )}
                {shortShares > 0 && (
                  <span
                    className={pnl >= 0 ? 'text-primary block' : 'text-danger block'}
                    title={`short ${shortShares} @ ¢${(s.shortBasis ?? 0).toFixed(2)} · unrealised P/L`}
                  >
                    S{shortShares} {pnl >= 0 ? '+' : ''}
                    {pnl}
                  </span>
                )}
                {s.sharesOwned === 0 && shortShares === 0 && (
                  <span className="text-border-hot">—</span>
                )}
              </span>

              <span className="flex items-center justify-end gap-1 pr-1">
                <Action
                  label="BUY"
                  tone="buy"
                  title={`Buy 1 share at ¢${s.price.toFixed(2)}`}
                  onClick={() => handleBuy(s.companyId)}
                />
                <Action
                  label="SELL"
                  tone="sell"
                  title="Sell 1 share"
                  disabled={s.sharesOwned <= 0}
                  onClick={() => handleSell(s.companyId)}
                />
                <Action
                  label="SHORT"
                  tone="short"
                  title="Bet the price falls — e.g. before you hack this company"
                  onClick={() => handleShort(s.companyId)}
                />
                <Action
                  label="COVER"
                  tone="cover"
                  title="Close the short and settle the P/L"
                  disabled={shortShares <= 0}
                  onClick={() => handleCover(s.companyId)}
                />
              </span>
            </div>
          );
        })}
      </div>

      <div className="border-t border-border pt-2 mt-2 flex items-center justify-between type-micro text-muted">
        <span>
          PORTFOLIO{' '}
          <span className="text-accent tabular-nums">
            ¢{portfolioValue().toFixed(2)}
          </span>
        </span>
        <span>
          SHORTS{' '}
          <span className="text-accent tabular-nums">
            ¢{shortExposure().toFixed(0)}
          </span>
        </span>
        <span>
          CASH{' '}
          <span className="text-accent tabular-nums">
            ¢{credits.toLocaleString()}
          </span>
        </span>
      </div>
      <div className="type-micro text-muted/70 italic mt-1 text-center">
        short a company before you hack it to profit from the crash — but
        trading a stock you sabotage draws SEC heat.
      </div>
    </div>
  );
}
