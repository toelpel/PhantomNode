import { beforeEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';
import { usePlayerStore } from './playerStore';

/**
 * ICS regional blackout (#241). Inducing a blackout darkens a node plus its
 * direct neighbours for a window, raises heat, and is pruned when the window
 * closes. The trace discount itself is TraceEngine.blackoutMitigation (unit-
 * tested there); here we test the store's timer + region behaviour.
 */
describe('networkStore ICS blackout', () => {
  let center: string;
  let neighbour: string;

  beforeEach(() => {
    useNetworkStore.setState({ blackouts: {} });
    usePlayerStore.setState({ heat: 0 });
    // Pick a real node with at least one connection to test the region spread.
    const withNeighbour = useNetworkStore
      .getState()
      .servers.find((s) => s.id !== 'gateway' && s.connections.length > 0)!;
    center = withNeighbour.id;
    neighbour = withNeighbour.connections[0]!;
  });

  const induce = (tick: number) =>
    useNetworkStore.getState().induceBlackout(center, tick);
  const active = (tick: number) =>
    useNetworkStore.getState().activeBlackouts(tick);

  it('darkens the center node and its direct neighbours', () => {
    induce(100);
    const set = active(100);
    expect(set.has(center)).toBe(true);
    expect(set.has(neighbour)).toBe(true);
  });

  it('raises heat when induced', () => {
    expect(usePlayerStore.getState().heat).toBe(0);
    induce(100);
    expect(usePlayerStore.getState().heat).toBeGreaterThan(0);
  });

  it('clears the region once the window closes', () => {
    induce(100);
    const until = useNetworkStore.getState().blackouts[center]!;
    // Inside the window: still darkened.
    expect(active(until - 1).has(center)).toBe(true);
    // At/after the window: gone.
    expect(active(until).has(center)).toBe(false);
    useNetworkStore.getState().tickBlackouts(until);
    expect(useNetworkStore.getState().blackouts[center]).toBeUndefined();
  });

  it('re-inducing extends the window, never shortens it', () => {
    induce(100);
    const first = useNetworkStore.getState().blackouts[center]!;
    // Re-induce earlier — must not pull the clear-tick back.
    induce(50);
    expect(useNetworkStore.getState().blackouts[center]).toBe(first);
    // Re-induce later — extends it.
    induce(200);
    expect(useNetworkStore.getState().blackouts[center]!).toBeGreaterThan(first);
  });

  it('is a no-op for an unknown center node', () => {
    useNetworkStore.getState().induceBlackout('does-not-exist', 100);
    expect(Object.keys(useNetworkStore.getState().blackouts)).toHaveLength(0);
  });
});
