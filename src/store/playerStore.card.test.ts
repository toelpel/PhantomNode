import { beforeEach, describe, it, expect } from 'vitest';
import { usePlayerStore } from './playerStore';
import { laneForAsset } from '../components/apps/vaultLanes';
import type { StolenAsset } from '../types/loot';

/**
 * A code card is a key you CARRY. The likely wrong turn is collapsing it into the
 * credential path — which pre-solves an auth phase and rotates cold, both of which
 * are wrong for something you are holding. Asserted, not promised.
 */

const card = (over: Partial<StolenAsset> = {}): StolenAsset => ({
  id: 'card-p1-10',
  kind: 'code_card',
  filename: 'dana-reyes-codecard-scan.pdf',
  sourceServerId: 'corp-b',
  sourceServerName: 'HOST',
  acquiredTick: 10,
  contents: 'grid',
  saleValue: 0,
  sold: false,
  fromMissionType: null,
  identityId: 'p-1',
  cardOwnerName: 'Dana Reyes',
  cardCoverage: 1,
  ...over,
});

describe('the code card is not a credential', () => {
  beforeEach(() => {
    usePlayerStore.getState().resetAll();
  });

  it('holding one adds nothing to the credential list', () => {
    usePlayerStore.getState().addAsset(card());
    expect(usePlayerStore.getState().credentials).toHaveLength(0);
  });

  it('pre-solves no host — credentialFor stays empty', () => {
    usePlayerStore.getState().addAsset(card());
    expect(usePlayerStore.getState().credentialFor('corp-b')).toBeUndefined();
  });

  it('never rotates — pruning credentials leaves it alone', () => {
    usePlayerStore.getState().addAsset(card());
    usePlayerStore.getState().pruneStaleCredentials(999_999);
    const held = usePlayerStore.getState().vault.find((a) => a.kind === 'code_card');
    expect(held).toBeTruthy();
    expect(held!.cardCoverage).toBe(1);
  });

  it('carries no sale value — it is a tool, not cash', () => {
    usePlayerStore.getState().addAsset(card());
    const held = usePlayerStore.getState().vault[0]!;
    expect(held.saleValue).toBe(0);
  });

  it('lands in the RECON lane, never in sell-fodder', () => {
    expect(
      laneForAsset(card(), { missions: [], discovered: new Set() }),
    ).toBe('recon');
  });

  it('a partial card keeps its coverage through the Vault', () => {
    usePlayerStore.getState().addAsset(card({ cardCoverage: 0.4 }));
    expect(usePlayerStore.getState().vault[0]!.cardCoverage).toBe(0.4);
  });

  it('round-trips whose card it is', () => {
    usePlayerStore.getState().addAsset(card());
    const held = usePlayerStore.getState().vault[0]!;
    expect(held.identityId).toBe('p-1');
    expect(held.cardOwnerName).toBe('Dana Reyes');
  });
});
