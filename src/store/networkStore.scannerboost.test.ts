import { beforeEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';

/**
 * Satellite UPLINK PIGGYBACK scanner boost (#243). A transient, time-boxed
 * range bonus that widens the ghost reach map-wide, pruned when its window
 * closes. The additive stacking with the hardware level is DiscoveryEngine's
 * job (tested there); here we test the store's timer.
 */
describe('networkStore scanner boost', () => {
  beforeEach(() => {
    useNetworkStore.setState({ scannerBoost: null });
  });

  const boost = (bonus: number, tick: number) =>
    useNetworkStore.getState().boostScanner(bonus, tick);
  const active = (tick: number) =>
    useNetworkStore.getState().activeScannerBonus(tick);

  it('applies a bonus that is live within the window', () => {
    boost(2, 100);
    expect(active(100)).toBe(2);
    const until = useNetworkStore.getState().scannerBoost!.untilTick;
    expect(active(until - 1)).toBe(2);
  });

  it('reports no bonus once the window closes', () => {
    boost(2, 100);
    const until = useNetworkStore.getState().scannerBoost!.untilTick;
    expect(active(until)).toBe(0);
  });

  it('prunes the boost on tick after expiry', () => {
    boost(2, 100);
    const until = useNetworkStore.getState().scannerBoost!.untilTick;
    useNetworkStore.getState().tickScannerBoost(until);
    expect(useNetworkStore.getState().scannerBoost).toBeNull();
  });

  it('refreshing keeps the longer window and the larger bonus', () => {
    boost(2, 100);
    const first = useNetworkStore.getState().scannerBoost!.untilTick;
    boost(3, 120); // later + bigger
    const b = useNetworkStore.getState().scannerBoost!;
    expect(b.bonus).toBe(3);
    expect(b.untilTick).toBeGreaterThan(first);
  });

  it('a weaker refresh never shrinks an active boost', () => {
    boost(3, 100);
    const strong = useNetworkStore.getState().scannerBoost!;
    boost(1, 100); // weaker bonus, same tick
    const after = useNetworkStore.getState().scannerBoost!;
    expect(after.bonus).toBe(3);
    expect(after.untilTick).toBe(strong.untilTick);
  });
});
