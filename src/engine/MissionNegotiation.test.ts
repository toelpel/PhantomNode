import { describe, it, expect } from 'vitest';
import { MissionEngine } from './MissionEngine';
import { mulberry32 } from './rng';
import type { Mission } from '../types/game';

const mk = (over: Partial<Mission> = {}): Mission => ({
  id: 'm1',
  title: 't',
  employer: 'e',
  description: 'd',
  targetServerId: 's',
  type: 'steal_file',
  reward: 1000,
  reputationGain: 5,
  securityLevel: 2,
  deadline: null,
  completed: false,
  failed: false,
  accepted: false,
  faction: 'independent',
  maxpayment: 1150,
  ...over,
});

const rate = (rating: number, choice: 'more' | 'half' | 'all', n = 4000) => {
  const rng = mulberry32(rating * 31 + choice.length);
  let wins = 0;
  for (let i = 0; i < n; i++) if (MissionEngine.negotiate(mk(), rating, choice, rng).success) wins++;
  return wins / n;
};

describe('MissionEngine.negotiate — probabilities', () => {
  it('higher rating improves the odds of every ask', () => {
    for (const c of ['more', 'half', 'all'] as const) {
      expect(rate(60, c)).toBeGreaterThan(rate(5, c));
    }
  });

  it('all-up-front is the hardest ask, more-money the easiest', () => {
    const r = 40;
    expect(rate(r, 'more')).toBeGreaterThan(rate(r, 'half'));
    expect(rate(r, 'half')).toBeGreaterThan(rate(r, 'all'));
  });
});

describe('MissionEngine.negotiate — outcome application', () => {
  const win = () => 0; // rng 0 → always below chance
  const lose = () => 0.999; // rng ~100 → always above cap

  it('a won "more" lifts the reward to the ceiling', () => {
    const o = MissionEngine.negotiate(mk({ reward: 1000, maxpayment: 1150 }), 50, 'more', win);
    expect(o.success).toBe(true);
    expect(o.reward).toBe(1150);
    expect(o.upfrontPaid).toBe(0);
  });

  it('a won "half" / "all" set the up-front amount', () => {
    expect(MissionEngine.negotiate(mk({ reward: 1000 }), 50, 'half', win).upfrontPaid).toBe(500);
    expect(MissionEngine.negotiate(mk({ reward: 1000 }), 50, 'all', win).upfrontPaid).toBe(1000);
  });

  it('a lost negotiation leaves the terms unchanged', () => {
    const o = MissionEngine.negotiate(mk({ reward: 1000, maxpayment: 1150 }), 3, 'more', lose);
    expect(o.success).toBe(false);
    expect(o.reward).toBe(1000);
    expect(o.upfrontPaid).toBe(0);
  });
});
