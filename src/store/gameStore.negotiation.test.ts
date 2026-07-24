import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';

/**
 * Negotiation is a pre-accept decision: it locks to one negotiation, credits any
 * up-front amount immediately, and the completion payout pays only the
 * remainder — so the total received always equals the (possibly-raised) reward.
 */
describe('gameStore — negotiateMission', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  const aMission = () => useGameStore.getState().missions.find((m) => !m.accepted)!;

  it('locks a contract to one negotiation', () => {
    const m = aMission();
    expect(useGameStore.getState().negotiateMission(m.id, 'more')).toBeTypeOf('boolean');
    expect(useGameStore.getState().missions.find((x) => x.id === m.id)!.negotiated).toBe(true);
    // A second attempt is refused and changes nothing.
    const creditsBefore = useGameStore.getState().credits;
    expect(useGameStore.getState().negotiateMission(m.id, 'all')).toBe(false);
    expect(useGameStore.getState().credits).toBe(creditsBefore);
  });

  it('a "more" negotiation keeps the reward within [original, ceiling]', () => {
    const m = aMission();
    const original = m.reward;
    const ceiling = m.maxpayment ?? Math.round(original * 1.15);
    useGameStore.getState().negotiateMission(m.id, 'more');
    const after = useGameStore.getState().missions.find((x) => x.id === m.id)!;
    expect(after.reward).toBeGreaterThanOrEqual(original);
    expect(after.reward).toBeLessThanOrEqual(ceiling);
  });

  it('up-front + remainder always sum to the reward (no double pay, no shortfall)', () => {
    const m = aMission();
    const reward = m.reward;
    const before = useGameStore.getState().credits;
    // "all" never changes the reward, only how it's split — so the total the
    // player nets over negotiate+complete equals the reward regardless of the
    // random outcome (elapsed 999 → speed bonus 1.0).
    useGameStore.getState().negotiateMission(m.id, 'all');
    useGameStore.getState().completeMission(m.id, 999);
    expect(useGameStore.getState().credits - before).toBe(reward);
  });
});
