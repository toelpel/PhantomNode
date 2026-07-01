import type { StockTicker } from '../types/game';

export const STOCK_TICKERS: StockTicker[] = [
  {
    companyId: 'corp-vantage',
    name: 'Vantage Systems',
    ticker: 'VNTG',
    price: 88.4,
    change: 2.1,
    sharesOwned: 0,
  },
  {
    companyId: 'corp-kronos',
    name: 'Kronos Financial',
    ticker: 'KRNX',
    price: 144.2,
    change: -0.8,
    sharesOwned: 0,
  },
  {
    companyId: 'corp-meridian',
    name: 'Meridian Biotech',
    ticker: 'MRDX',
    price: 33.1,
    change: 5.4,
    sharesOwned: 0,
  },
  {
    companyId: 'corp-helix',
    name: 'HELIX Industries',
    ticker: 'HELX',
    price: 220.0,
    change: 0.0,
    sharesOwned: 0,
  },
  {
    companyId: 'corp-vance',
    name: 'VANCE Corporation',
    ticker: 'VNCE',
    price: 198.5,
    change: -1.2,
    sharesOwned: 0,
  },
  {
    companyId: 'bank-helios',
    name: 'Helios Credit',
    ticker: 'HELS',
    price: 55.75,
    change: 0.3,
    sharesOwned: 0,
  },
];

// Long-side cap. Raised from the old ¢50k (which existed purely to make the
// market irrelevant) now that shorting + insider heat give it real stakes.
export const STOCK_PORTFOLIO_CAP = 150000;

// Cap on open short *notional* (shares × basis) so an insider play is a bet,
// not an infinite money printer.
export const SHORT_EXPOSURE_CAP = 120000;

/**
 * Realised P/L of covering `shares` of a short opened at `basis`, now priced at
 * `price`. Positive when the price fell (your hack worked). Pure — tested.
 */
export function shortPnl(basis: number, price: number, shares: number): number {
  return Math.round((basis - price) * shares);
}
