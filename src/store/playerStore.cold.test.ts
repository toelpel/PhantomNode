import { beforeEach, describe, it, expect } from 'vitest';
import { usePlayerStore } from './playerStore';
import {
  ColdEngine,
  IMAGE_PULL_HEAT,
  IMAGE_STALE_TICKS,
  NOISE_BURN,
  NOISE_BURN_HEAT,
  NOISE_THRESHOLDS,
} from '../engine/ColdEngine';

const player = () => usePlayerStore.getState();

describe('playerStore — cold approach images', () => {
  beforeEach(() => {
    usePlayerStore.setState({ coldImages: [], heat: 0, credentials: [] });
  });

  it('pulling an image costs heat and starts empty', () => {
    const img = player().pullColdImage('corp-a', 100);
    expect(img).toMatchObject({ serverId: 'corp-a', acquiredTick: 100, found: [], noise: 0 });
    expect(player().heat).toBe(IMAGE_PULL_HEAT);
    expect(player().coldImageFor('corp-a')).toBeDefined();
  });

  it('re-opening a target you are already working charges nothing and keeps the evidence', () => {
    player().pullColdImage('corp-a', 100);
    player().bankColdLink('corp-a', 'l0');
    player().addColdNoise('corp-a', 12);

    const again = player().pullColdImage('corp-a', 400);
    expect(player().heat).toBe(IMAGE_PULL_HEAT); // not charged twice
    expect(again.found).toEqual(['l0']);
    expect(again.noise).toBe(12);
    expect(again.acquiredTick).toBe(100); // the shelf life does not reset
    expect(player().coldImages).toHaveLength(1);
  });

  it('banks a link once, in the order found', () => {
    player().pullColdImage('corp-a', 0);
    player().bankColdLink('corp-a', 'l2');
    player().bankColdLink('corp-a', 'l0');
    player().bankColdLink('corp-a', 'l2'); // duplicate
    expect(player().coldImageFor('corp-a')!.found).toEqual(['l2', 'l0']);
  });

  it('quiet work accumulates noise without costing heat', () => {
    player().pullColdImage('corp-a', 0);
    const r = player().addColdNoise('corp-a', NOISE_THRESHOLDS[0]!.at - 1);
    expect(r.heat).toBe(0);
    expect(r.burned).toBe(false);
    expect(player().heat).toBe(IMAGE_PULL_HEAT);
  });

  it('crossing a noise threshold charges heat exactly once', () => {
    player().pullColdImage('corp-a', 0);
    const first = NOISE_THRESHOLDS[0]!;
    player().addColdNoise('corp-a', first.at);
    expect(player().heat).toBe(IMAGE_PULL_HEAT + first.heat);
    // Staying past it costs nothing further until the next line.
    player().addColdNoise('corp-a', 1);
    expect(player().heat).toBe(IMAGE_PULL_HEAT + first.heat);
  });

  it('a sweep past the ceiling burns the image and takes the evidence with it', () => {
    player().pullColdImage('corp-a', 0);
    player().bankColdLink('corp-a', 'l0');
    const r = player().addColdNoise('corp-a', NOISE_BURN);
    expect(r.burned).toBe(true);
    expect(player().coldImageFor('corp-a')).toBeUndefined();
    // Every threshold it vaulted over, plus the burn itself.
    const thresholds = NOISE_THRESHOLDS.reduce((s, t) => s + t.heat, 0);
    expect(player().heat).toBe(IMAGE_PULL_HEAT + thresholds + NOISE_BURN_HEAT);
  });

  it('noise against an image you do not hold is a no-op, not a crash', () => {
    const r = player().addColdNoise('nothing-here', 50);
    expect(r).toEqual({ noise: 0, heat: 0, burned: false });
    expect(player().heat).toBe(0);
  });

  it('heat stays clamped even when a burn lands on an already-hot identity', () => {
    usePlayerStore.setState({ heat: 96 });
    player().pullColdImage('corp-a', 0);
    player().addColdNoise('corp-a', NOISE_BURN);
    expect(player().heat).toBe(100);
  });

  it('prunes only images the host has moved on from', () => {
    player().pullColdImage('fresh', 1000);
    player().pullColdImage('aged', 0);
    const dropped = player().pruneStaleColdImages(IMAGE_STALE_TICKS);
    expect(dropped).toEqual(['aged']);
    expect(player().coldImages.map((i) => i.serverId)).toEqual(['fresh']);
  });

  it('discards an image outright', () => {
    player().pullColdImage('corp-a', 0);
    player().discardColdImage('corp-a');
    expect(player().coldImages).toHaveLength(0);
  });

  it('a new identity keeps no images', () => {
    player().pullColdImage('corp-a', 0);
    player().resetAll();
    expect(player().coldImages).toEqual([]);
  });
});

describe('playerStore — a cold credential is just a credential', () => {
  beforeEach(() => {
    usePlayerStore.setState({ coldImages: [], heat: 0, credentials: [] });
  });

  it('lands on the same shelf the auth phase already reads', () => {
    player().addCredential({
      serverId: 'corp-a',
      quality: 1,
      rotatesAtTick: 500,
      coldSourceId: 'cold:corp-a',
    });
    const cred = player().credentialFor('corp-a');
    expect(cred?.quality).toBe(1);
    expect(cred?.coldSourceId).toBe('cold:corp-a');
    // …and it rotates like any other, so cold intel is perishable too.
    expect(player().pruneStaleCredentials(600)).toEqual(['corp-a']);
  });

  it('does not stack with a phished one — the last approach wins', () => {
    player().addCredential({ serverId: 'corp-a', quality: 0.5 });
    player().addCredential({ serverId: 'corp-a', quality: 1, coldSourceId: 'cold:corp-a' });
    expect(player().credentials.filter((c) => c.serverId === 'corp-a')).toHaveLength(1);
    expect(player().credentialFor('corp-a')?.quality).toBe(1);
  });

  it('counts as having worked the maintainer, so the Sentinel boots half-blind', () => {
    player().addCredential({
      serverId: 'corp-a',
      quality: 1,
      rotatesAtTick: 500,
      coldSourceId: 'cold:corp-a',
    });
    expect(player().isMaintainerPhished('corp-a', 100)).toBe(true);
  });
});

describe('playerStore — the engine and the store agree on burning', () => {
  it('the store burns exactly where ColdEngine says it does', () => {
    usePlayerStore.setState({ coldImages: [], heat: 0 });
    player().pullColdImage('edge', 0);
    player().addColdNoise('edge', NOISE_BURN - 1);
    expect(ColdEngine.isBurned(NOISE_BURN - 1)).toBe(false);
    expect(player().coldImageFor('edge')).toBeDefined();
    player().addColdNoise('edge', 1);
    expect(player().coldImageFor('edge')).toBeUndefined();
  });
});
