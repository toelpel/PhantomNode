import { beforeEach, describe, it, expect } from 'vitest';
import { usePlayerStore } from './playerStore';
import type { StolenAsset } from '../types/loot';

const asset = (over: Partial<StolenAsset> = {}): StolenAsset => ({
  id: 'a1',
  kind: 'file',
  filename: 'x.db',
  sourceServerId: 'srv',
  sourceServerName: 'S',
  acquiredTick: 0,
  contents: '',
  saleValue: 500,
  sold: false,
  fromMissionType: 'steal_file',
  ...over,
});

/**
 * D1: an asset spent on its non-cash use (useAsset) is marked `used` and can no
 * longer be resold — the "sell now vs keep as key" choice is a real one-shot.
 */
describe('playerStore.useAsset (D1)', () => {
  beforeEach(() => {
    usePlayerStore.setState({ vault: [asset()] });
  });

  it('marks an asset used and blocks reselling it', () => {
    expect(usePlayerStore.getState().useAsset('a1').ok).toBe(true);
    expect(usePlayerStore.getState().vault[0]!.used).toBe(true);
    expect(usePlayerStore.getState().sellAsset('a1').ok).toBe(false);
  });

  it('cannot use an already-sold asset (no double-dip)', () => {
    usePlayerStore.setState({ vault: [asset({ sold: true })] });
    expect(usePlayerStore.getState().useAsset('a1').ok).toBe(false);
  });

  it('cannot use an already-used asset twice', () => {
    usePlayerStore.getState().useAsset('a1');
    expect(usePlayerStore.getState().useAsset('a1').ok).toBe(false);
  });
});
