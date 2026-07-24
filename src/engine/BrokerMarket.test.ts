import { describe, it, expect, beforeEach } from 'vitest';
import { BrokerMarket, FREELANCE_RESALE_MULT } from './BrokerMarket';

describe('BrokerMarket.resaleValue — the one shared resale price', () => {
  beforeEach(() => BrokerMarket.reset());

  it('applies the freelance multiplier on top of sector + heat', () => {
    const sector = 'finance' as const;
    const tick = 100;
    const raw = 1000;
    const sectorMult = BrokerMarket.multiplierFor(tick, sector);
    const heatMult = BrokerMarket.heatMultiplier(tick - 0);
    const expected = Math.round(raw * sectorMult * heatMult * FREELANCE_RESALE_MULT);
    expect(BrokerMarket.resaleValue(raw, sector, 0, tick)).toBe(expected);
  });

  it('is strictly the freelance fraction of the un-multiplied broker value', () => {
    // This is the regression guard for the old mobile-quotes-higher bug: the
    // resale is always FREELANCE_RESALE_MULT of what sector×heat would pay, so
    // any surface calling this function cannot omit the multiplier.
    const sector = 'core' as const;
    const tick = 0;
    const withoutFreelance =
      1000 * BrokerMarket.multiplierFor(tick, sector) * BrokerMarket.heatMultiplier(tick);
    expect(BrokerMarket.resaleValue(1000, sector, 0, tick)).toBe(
      Math.round(withoutFreelance * FREELANCE_RESALE_MULT),
    );
    expect(FREELANCE_RESALE_MULT).toBeLessThan(1);
  });

  it('decays with age past the fresh window', () => {
    const fresh = BrokerMarket.resaleValue(1000, 'core', 0, 100);
    const aged = BrokerMarket.resaleValue(1000, 'core', 0, 3000);
    expect(aged).toBeLessThan(fresh);
  });
});
