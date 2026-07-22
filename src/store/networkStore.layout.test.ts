import { beforeEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';

/**
 * Hand-arranged NetMap positions. The contract that matters: the override is a
 * separate, cosmetic layer — it never edits the world data — and it can always
 * be thrown away to get the stock map back.
 */
describe('networkStore layout overrides', () => {
  beforeEach(() => {
    useNetworkStore.setState({ layout: {} });
  });

  const anyServerId = () => useNetworkStore.getState().servers[0]!.id;

  it('starts empty (stock layout)', () => {
    expect(useNetworkStore.getState().layout).toEqual({});
  });

  it('parks a node and rounds to whole world units', () => {
    const id = anyServerId();
    useNetworkStore.getState().setServerPosition(id, 120.4, -37.8);
    expect(useNetworkStore.getState().layout[id]).toEqual({ x: 120, y: -38 });
  });

  it('leaves the world data untouched — engines read coordinates from there', () => {
    const id = anyServerId();
    const before = useNetworkStore.getState().servers.find((s) => s.id === id)!;
    const { x, y } = before;
    useNetworkStore.getState().setServerPosition(id, x + 500, y + 500);
    const after = useNetworkStore.getState().servers.find((s) => s.id === id)!;
    expect(after.x).toBe(x);
    expect(after.y).toBe(y);
  });

  it('overwrites a previous position for the same node', () => {
    const id = anyServerId();
    useNetworkStore.getState().setServerPosition(id, 10, 10);
    useNetworkStore.getState().setServerPosition(id, 20, 30);
    expect(useNetworkStore.getState().layout[id]).toEqual({ x: 20, y: 30 });
    expect(Object.keys(useNetworkStore.getState().layout)).toHaveLength(1);
  });

  it('keeps positions of other nodes when one moves', () => {
    const [a, b] = useNetworkStore.getState().servers;
    useNetworkStore.getState().setServerPosition(a!.id, 1, 2);
    useNetworkStore.getState().setServerPosition(b!.id, 3, 4);
    expect(useNetworkStore.getState().layout[a!.id]).toEqual({ x: 1, y: 2 });
    expect(useNetworkStore.getState().layout[b!.id]).toEqual({ x: 3, y: 4 });
  });

  it('ignores unknown ids so a stale drag cannot invent a node', () => {
    useNetworkStore.getState().setServerPosition('not-a-server', 5, 5);
    expect(useNetworkStore.getState().layout).toEqual({});
  });

  it('resetLayout drops every override', () => {
    const id = anyServerId();
    useNetworkStore.getState().setServerPosition(id, 99, 99);
    useNetworkStore.getState().resetLayout();
    expect(useNetworkStore.getState().layout).toEqual({});
  });
});
