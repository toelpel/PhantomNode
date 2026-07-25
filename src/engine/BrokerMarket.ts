import type { Sector } from '../types/sector';

/**
 * Rolling broker demand. The fence cares more about some sectors than others
 * in any given window; demand rotates so the vault becomes a "sell-now vs
 * hold" decision instead of a one-click cash-out.
 *
 * Two sources of demand:
 *   1. Deterministic rotation — head ticks over every BROKER_WINDOW ticks.
 *      At any time *4* sectors are elevated (1 HOT + 3 WARM) and 2 are COLD.
 *   2. Event spikes — WorldEvents can call `spike(sector, untilTick, mult)`
 *      to force a sector HOT for a window, surfaced as a broker mail.
 */
export interface BrokerOffer {
  sector: Sector;
  multiplier: number;
  blurb: string;
  spiked: boolean;
}

const SECTOR_ORDER: Sector[] = [
  'finance',
  'biotech',
  'insurance',
  'energy',
  'logistics',
  'media',
  'defense',
  'crypto',
  'research',
  'civic',
  'underground',
  'telecom',
  'identity',
  'ics',
  'gambling',
  'aerospace',
  'core',
];

const BROKER_WINDOW = 240;
const HOT_MULT = 1.6;
const WARM_MULT = 1.25;
const COLD_MULT = 0.55;
/**
 * Broker resale is a fraction of raw value — freelance stolen data is a trickle
 * of income, deliberately worse than fulfilling a contract. Delivering a payload
 * to its employer pays the full contract reward; dumping it here does not.
 */
export const FREELANCE_RESALE_MULT = 0.6;

interface Spike {
  untilTick: number;
  multiplier: number;
}
const SPIKES: Partial<Record<Sector, Spike>> = {};

/** Expose active spikes for the Vault countdown UI. */
export function activeSpikes(currentTick: number): Array<{
  sector: Sector;
  remaining: number;
  multiplier: number;
}> {
  return Object.entries(SPIKES)
    .filter(
      ([, sp]) => sp && sp.untilTick > currentTick,
    )
    .map(([sector, sp]) => ({
      sector: sector as Sector,
      remaining: sp!.untilTick - currentTick,
      multiplier: sp!.multiplier,
    }))
    .sort((a, b) => a.remaining - b.remaining);
}

export const BrokerMarket = {
  multiplierFor(tick: number, sector: Sector): number {
    // Event-driven spike wins outright if active and not expired.
    const spike = SPIKES[sector];
    if (spike && spike.untilTick > tick) return spike.multiplier;

    const offset = Math.floor(tick / BROKER_WINDOW) % SECTOR_ORDER.length;
    const idx = SECTOR_ORDER.indexOf(sector);
    if (idx === -1) return 1;
    const N = SECTOR_ORDER.length;
    const dist = (((idx - offset) % N) + N) % N;
    // 4 elevated slots: head (HOT) + neighbours ±1 ±2 (WARM)
    if (dist === 0) return HOT_MULT;
    if (dist === 1 || dist === 2 || dist === N - 1 || dist === N - 2) {
      return WARM_MULT;
    }
    // 2 cold slots at the opposite side of the wheel.
    const halfN = Math.floor(N / 2);
    if (dist === halfN || dist === halfN - 1) return COLD_MULT;
    return 1.0;
  },

  currentOffers(tick: number): BrokerOffer[] {
    return SECTOR_ORDER.map((sector) => {
      const mult = this.multiplierFor(tick, sector);
      const spike = SPIKES[sector];
      const spiked = !!(spike && spike.untilTick > tick);
      return {
        sector,
        multiplier: mult,
        blurb: this.blurbFor(mult, spiked),
        spiked,
      };
    });
  },

  blurbFor(mult: number, spiked = false): string {
    if (spiked) return `EVENT — ${Math.round((mult - 1) * 100)}% spike`;
    if (mult >= HOT_MULT) return `HOT — ${Math.round((mult - 1) * 100)}% over baseline`;
    if (mult >= WARM_MULT) return `WARM — ${Math.round((mult - 1) * 100)}% premium`;
    if (mult <= COLD_MULT) return `SATURATED — ${Math.round((1 - mult) * 100)}% discount`;
    return 'baseline';
  },

  heatMultiplier(ageTicks: number): number {
    const FRESH = 600;
    if (ageTicks <= FRESH) return 1;
    const decay = (ageTicks - FRESH) * 0.001;
    return Math.max(0.6, 1 - decay);
  },

  /**
   * What the broker actually pays for a freelance stolen asset — the single
   * source of truth for resale value, so desktop and mobile can never quote
   * different numbers. Freelance resale is a deliberate trickle
   * (`FREELANCE_RESALE_MULT`), worse than delivering to an employer.
   */
  resaleValue(saleValue: number, sector: Sector, acquiredTick: number, tick: number): number {
    return Math.round(
      saleValue *
        this.multiplierFor(tick, sector) *
        this.heatMultiplier(tick - acquiredTick) *
        FREELANCE_RESALE_MULT,
    );
  },

  /** Force a sector HOT (or to a given multiplier) until untilTick. */
  spike(sector: Sector, untilTick: number, multiplier = HOT_MULT) {
    SPIKES[sector] = { untilTick, multiplier };
  },

  /** Clear expired spikes — cheap, called from gameStore.tick periodically. */
  prune(currentTick: number) {
    Object.keys(SPIKES).forEach((k) => {
      const sect = k as Sector;
      const sp = SPIKES[sect];
      if (sp && sp.untilTick <= currentTick) delete SPIKES[sect];
    });
  },

  /** Wipe all spikes — called from gameStore.hardReset for new identities. */
  reset() {
    Object.keys(SPIKES).forEach((k) => delete SPIKES[k as Sector]);
  },
};
