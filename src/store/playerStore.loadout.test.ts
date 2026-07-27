import { beforeEach, describe, it, expect } from 'vitest';
import { usePlayerStore } from './playerStore';
import { useNetworkStore } from './networkStore';
import type { Software } from '../types/player';
import type { HackSession } from '../types/network';

const tool = (id: string, version: number): Software => ({
  id,
  name: id,
  version,
  category: 'proxy_bypass',
  cpuCost: 1,
  price: 0,
  description: '',
});

// A minimal live session carrying just a loadout (all usableSoftware reads).
const sessionWithLoadout = (toolIds: string[]): HackSession =>
  ({
    loadout: toolIds.map((id) => ({ category: 'proxy_bypass', toolId: id })),
  }) as unknown as HackSession;

describe('playerStore.usableSoftware loadout filtering (L1)', () => {
  beforeEach(() => {
    usePlayerStore.setState({
      software: [tool('proxyA', 1), tool('proxyB', 2)],
      hardware: {
        cpuSlots: 4,
        cpuLevel: 4,
        ramGb: 8,
        modemSpeed: 4,
        encryption: 1,
        scanner: 1,
        sensor: 0,
        gpu: 0,
        soundcard: 0,
  motion: 0,
      },
    });
    useNetworkStore.setState({ session: null });
  });

  it('out of session, every runnable tool is available (best version first)', () => {
    const usable = usePlayerStore.getState().usableSoftware('proxy_bypass');
    expect(usable.map((s) => s.id)).toEqual(['proxyB', 'proxyA']);
  });

  it('in a live session, only the loaded tools are available', () => {
    useNetworkStore.setState({ session: sessionWithLoadout(['proxyA']) });
    const usable = usePlayerStore.getState().usableSoftware('proxy_bypass');
    expect(usable.map((s) => s.id)).toEqual(['proxyA']); // proxyB was left behind
  });

  it('a tool not in the loadout is unavailable even though it can run', () => {
    useNetworkStore.setState({ session: sessionWithLoadout(['proxyB']) });
    const usable = usePlayerStore.getState().usableSoftware('proxy_bypass');
    expect(usable.some((s) => s.id === 'proxyA')).toBe(false);
  });

  it('defaultLoadout draws from the player’s own software + hardware', () => {
    const kit = usePlayerStore.getState().defaultLoadout();
    expect(kit.some((l) => l.category === 'proxy_bypass')).toBe(true);
  });
});
