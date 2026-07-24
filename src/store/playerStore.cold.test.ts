import { beforeEach, describe, it, expect } from 'vitest';
import { usePlayerStore } from './playerStore';
import { CREDENTIAL_ROTATE_TICKS } from '../engine/PhishingEngine';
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

  it('the capture completeness comes from the current scanner level', () => {
    const setScanner = (n: number) =>
      usePlayerStore.setState((s) => ({ hardware: { ...s.hardware, scanner: n } }));

    setScanner(1);
    usePlayerStore.setState({ coldImages: [] });
    expect(player().pullColdImage('weak', 0).completeness).toBe(
      ColdEngine.completenessForScanner(1),
    );

    setScanner(5);
    usePlayerStore.setState({ coldImages: [] });
    expect(player().pullColdImage('strong', 0).completeness).toBe(1);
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

describe('playerStore — reconstruction jobs', () => {
  beforeEach(() => {
    usePlayerStore.setState((s) => ({
      coldImages: [],
      coldJobs: [],
      heat: 0,
      hardware: { ...s.hardware, scanner: 3 },
    }));
  });

  it('starting a job charges heat once and grants no image yet', () => {
    const { job } = player().startColdJob('corp-a', 100);
    expect(job).not.toBeNull();
    expect(job!.serverId).toBe('corp-a');
    expect(job!.doneTick).toBeGreaterThan(100);
    expect(player().heat).toBe(IMAGE_PULL_HEAT);
    expect(player().coldImageFor('corp-a')).toBeUndefined();
    expect(player().coldJobFor('corp-a')).toBeDefined();
  });

  it('duration and completeness come from the scanner at start', () => {
    usePlayerStore.setState((s) => ({ hardware: { ...s.hardware, scanner: 5 } }));
    const { job } = player().startColdJob('fast', 0);
    expect(job!.doneTick - job!.startTick).toBe(ColdEngine.reconstructionTicksFor(5));
    expect(job!.completeness).toBe(1);
  });

  it('a higher scanner is never slower to reconstruct', () => {
    let prev = Infinity;
    for (let lvl = 1; lvl <= 5; lvl++) {
      const t = ColdEngine.reconstructionTicksFor(lvl);
      expect(t).toBeLessThanOrEqual(prev);
      prev = t;
    }
  });

  it('refuses a second job for a host already imaged or in flight', () => {
    player().startColdJob('corp-a', 0);
    expect(player().startColdJob('corp-a', 5).reason).toBe('in_flight');
    // Complete it, then a held image blocks a fresh job.
    player().tickColdJobs(9999);
    expect(player().startColdJob('corp-a', 10000).reason).toBe('held');
  });

  it('enforces the queue cap', () => {
    for (let i = 0; i < 3; i++) player().startColdJob(`s${i}`, 0);
    const heatBefore = player().heat;
    expect(player().startColdJob('overflow', 0).reason).toBe('queue_full');
    expect(player().heat).toBe(heatBefore); // a refused job costs nothing
  });

  it('a finished job banks an image at its completeness, without more heat', () => {
    const { job } = player().startColdJob('corp-a', 100);
    const heatAfterStart = player().heat;
    // Not done yet.
    expect(player().tickColdJobs(job!.doneTick - 1)).toEqual([]);
    expect(player().coldImageFor('corp-a')).toBeUndefined();
    // Done.
    const ready = player().tickColdJobs(job!.doneTick);
    expect(ready).toEqual(['corp-a']);
    const img = player().coldImageFor('corp-a');
    expect(img).toBeDefined();
    expect(img!.completeness).toBe(job!.completeness);
    expect(img!.acquiredTick).toBe(job!.doneTick);
    expect(player().coldJobFor('corp-a')).toBeUndefined();
    expect(player().heat).toBe(heatAfterStart); // no heat on completion
  });

  it('a new identity clears jobs in flight', () => {
    player().startColdJob('corp-a', 0);
    player().resetAll();
    expect(player().coldJobs).toEqual([]);
  });
});

describe('playerStore — applying a found full-disk dump', () => {
  beforeEach(() => {
    usePlayerStore.setState({ coldImages: [], coldJobs: [] });
  });

  it('banks a complete image where nothing was held', () => {
    expect(player().applyFoundDump('corp-a', 100)).toBe(true);
    const img = player().coldImageFor('corp-a');
    expect(img?.completeness).toBe(1);
    expect(img?.acquiredTick).toBe(100);
  });

  it('replaces a shallower held capture but keeps its progress', () => {
    usePlayerStore.setState({
      coldImages: [
        { serverId: 'corp-a', acquiredTick: 0, found: ['l0'], noise: 12, completeness: 0.45 },
      ],
    });
    expect(player().applyFoundDump('corp-a', 200)).toBe(true);
    const img = player().coldImageFor('corp-a');
    expect(img?.completeness).toBe(1);
    expect(img?.found).toEqual(['l0']); // evidence already gathered survives
    expect(img?.noise).toBe(12);
  });

  it('never downgrades a capture already full', () => {
    usePlayerStore.setState({
      coldImages: [{ serverId: 'corp-a', acquiredTick: 5, found: [], noise: 0, completeness: 1 }],
    });
    expect(player().applyFoundDump('corp-a', 300)).toBe(false);
    expect(player().coldImageFor('corp-a')!.acquiredTick).toBe(5); // untouched
  });

  it('cancels a reconstruction still in flight for that host', () => {
    usePlayerStore.setState({
      coldJobs: [{ serverId: 'corp-a', startTick: 0, doneTick: 999, completeness: 0.6 }],
    });
    expect(player().applyFoundDump('corp-a', 50)).toBe(true);
    expect(player().coldJobFor('corp-a')).toBeUndefined();
    expect(player().coldImageFor('corp-a')?.completeness).toBe(1);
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

describe('playerStore — banked exploit doors (one door per image)', () => {
  beforeEach(() => {
    usePlayerStore.setState({ coldImages: [], coldPayouts: [], credentials: [], heat: 0 });
  });

  it('an auth door lands as a cold credential, not a payout', () => {
    player().bankColdExploit('corp-a', 'auth', 1, 100);
    expect(player().credentialFor('corp-a')?.coldSourceId).toBe('cold:corp-a');
    expect(player().coldPayoutFor('corp-a', 100)).toBeUndefined();
  });

  it('a proxy door lands as a payout, not a credential', () => {
    player().bankColdExploit('corp-a', 'proxy', 1, 100);
    const p = player().coldPayoutFor('corp-a', 100);
    expect(p).toMatchObject({ serverId: 'corp-a', kind: 'proxy', quality: 1 });
    expect(player().credentialFor('corp-a')).toBeUndefined();
  });

  it('a file door carries its detail', () => {
    player().bankColdExploit('corp-a', 'file', 0.5, 100, 'ledger_2027.db');
    expect(player().coldPayoutFor('corp-a', 100)).toMatchObject({
      kind: 'file',
      detail: 'ledger_2027.db',
    });
  });

  it('banking any door for a server clears every other door it held', () => {
    // The one-door rule, enforced at the single point it can break. Generation
    // can't actually produce two kinds for one server (the door is fixed per
    // run), so this is the belt-and-suspenders guard, asserted directly.
    player().bankColdExploit('corp-a', 'auth', 1, 100);
    player().bankColdExploit('corp-a', 'proxy', 1, 100);
    expect(player().credentialFor('corp-a')).toBeUndefined();
    expect(player().coldPayoutFor('corp-a', 100)?.kind).toBe('proxy');

    player().bankColdExploit('corp-a', 'file', 1, 100, 'x.db');
    expect(player().coldPayouts.filter((p) => p.serverId === 'corp-a')).toHaveLength(1);
    expect(player().coldPayoutFor('corp-a', 100)?.kind).toBe('file');
  });

  it('a phished credential for the same server is left alone', () => {
    // The one-door rule is scoped to COLD doors. A credential the player
    // phished is a different approach and must survive.
    player().addCredential({ serverId: 'corp-a', quality: 0.5 });
    player().bankColdExploit('corp-a', 'proxy', 1, 100);
    expect(player().credentialFor('corp-a')?.quality).toBe(0.5);
    expect(player().coldPayoutFor('corp-a', 100)?.kind).toBe('proxy');
  });

  it('consuming a payout removes it', () => {
    player().bankColdExploit('corp-a', 'proxy', 1, 100);
    expect(player().consumeColdPayout('corp-a')?.kind).toBe('proxy');
    expect(player().coldPayoutFor('corp-a', 100)).toBeUndefined();
  });

  it('a payout rotates on the credential clock', () => {
    player().bankColdExploit('corp-a', 'proxy', 1, 100);
    // Fresh right up to the rotation tick, cold after.
    expect(player().coldPayoutFor('corp-a', 100 + CREDENTIAL_ROTATE_TICKS - 1)).toBeDefined();
    const dropped = player().pruneStaleColdPayouts(100 + CREDENTIAL_ROTATE_TICKS);
    expect(dropped).toEqual(['corp-a']);
    expect(player().coldPayouts).toHaveLength(0);
  });

  it('a stale payout no longer resolves via the fresh lookup', () => {
    player().bankColdExploit('corp-a', 'proxy', 1, 100);
    expect(player().coldPayoutFor('corp-a', 100 + CREDENTIAL_ROTATE_TICKS + 5)).toBeUndefined();
  });

  it('a new identity keeps no payouts', () => {
    player().bankColdExploit('corp-a', 'proxy', 1, 100);
    player().resetAll();
    expect(player().coldPayouts).toEqual([]);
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
