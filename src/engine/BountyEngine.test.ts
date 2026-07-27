import { describe, it, expect } from 'vitest';
import { BountyEngine, BUYOUT_MARKUP } from './BountyEngine';
import { MissionEngine } from './MissionEngine';
import type { Mission } from '../types/game';

const build = (over: Partial<Parameters<typeof BountyEngine.build>[0]> = {}) =>
  BountyEngine.build({
    logId: 'log-1',
    reportedById: 'corp-helix',
    reportedByName: 'HELIX Core',
    employer: 'HELIX',
    severity: 0.5,
    securityLevel: 3,
    currentTick: 1000,
    ...over,
  });

describe('BountyEngine.termsFor', () => {
  const terms = (severity: number, securityLevel = 3, logId = 'l') =>
    BountyEngine.termsFor({ severity, securityLevel, logId });

  it('pays more the worse the footprint was', () => {
    const out = [0, 0.25, 0.5, 0.75, 1].map((s) => terms(s).reward);
    for (let i = 1; i < out.length; i += 1) {
      expect(out[i]!).toBeGreaterThan(out[i - 1]!);
    }
  });

  it('pays more the harder the host was', () => {
    const out = [1, 2, 3, 4, 5].map((sec) => terms(0.5, sec).reward);
    for (let i = 1; i < out.length; i += 1) {
      expect(out[i]!).toBeGreaterThan(out[i - 1]!);
    }
  });

  it('is taken sooner the worse it is — a serious job leaves less time', () => {
    const out = [0, 0.5, 1].map((s) => terms(s).pickupDelay);
    expect(out[1]!).toBeLessThan(out[0]!);
    expect(out[2]!).toBeLessThan(out[1]!);
  });

  it('always leaves a window to react', () => {
    for (const s of [0, 0.5, 1]) {
      for (const sec of [1, 3, 5]) {
        expect(terms(s, sec).pickupDelay).toBeGreaterThan(0);
      }
    }
  });

  it('stays inside its reward band at the extremes', () => {
    expect(terms(0, 1).reward).toBeGreaterThan(0);
    expect(terms(1, 5).reward).toBeLessThan(20000);
  });

  it('clamps nonsense input rather than producing nonsense terms', () => {
    const low = terms(-5, -3);
    const high = terms(99, 99);
    expect(low.reward).toBeGreaterThan(0);
    expect(high.reward).toBeLessThan(20000);
    expect(low.pickupDelay).toBeGreaterThan(0);
    expect(high.pickupDelay).toBeGreaterThan(0);
  });

  it('costs more to buy out than it pays — you are outbidding an employer', () => {
    const t = terms(0.6);
    expect(t.buyoutCost).toBeGreaterThan(t.reward);
    expect(t.buyoutCost).toBe(Math.round(t.reward * BUYOUT_MARKUP));
  });

  it('is deterministic per footprint — the same evidence prices the same', () => {
    expect(terms(0.5, 3, 'same')).toEqual(terms(0.5, 3, 'same'));
  });

  it('varies across footprints, so two bounties are not clones', () => {
    const rewards = new Set(
      Array.from({ length: 20 }, (_, i) => terms(0.5, 3, `l${i}`).reward),
    );
    expect(rewards.size).toBeGreaterThan(1);
  });
});

describe('BountyEngine.build', () => {
  it('targets the gateway and uses the trace_hacker verb', () => {
    const m = build();
    expect(m.targetServerId).toBe('gateway');
    expect(m.type).toBe('trace_hacker');
  });

  it('is never accepted, completed or failed on arrival', () => {
    const m = build();
    expect(m.accepted).toBe(false);
    expect(m.completed).toBe(false);
    expect(m.failed).toBe(false);
  });

  it('pays the player no reputation — it is not their job', () => {
    expect(build().reputationGain).toBe(0);
  });

  it('carries the evidence, the reporting host and the pickup deadline', () => {
    const m = build({ logId: 'log-x', reportedById: 'bank-1', currentTick: 500 });
    expect(m.bounty?.evidenceLogId).toBe('log-x');
    expect(m.bounty?.reportedById).toBe('bank-1');
    expect(m.bounty?.postedAtTick).toBe(500);
    expect(m.bounty!.pickupAtTick).toBeGreaterThan(500);
  });

  it('names the reporting host in the title, so the listing is self-explaining', () => {
    expect(build({ reportedByName: 'Vance Data' }).title).toContain('Vance Data');
  });

  it('gives the same footprint the same id, every time', () => {
    expect(build({ logId: 'dup' }).id).toBe(build({ logId: 'dup' }).id);
    expect(BountyEngine.idFor('dup')).toBe(build({ logId: 'dup' }).id);
  });

  it('clamps the security level into the world scale', () => {
    expect(build({ securityLevel: 99 }).securityLevel).toBe(5);
    expect(build({ securityLevel: -4 }).securityLevel).toBe(1);
  });
});

describe('BountyEngine — countdown and state', () => {
  it('counts down and floors at zero', () => {
    const m = build({ currentTick: 100 });
    const at = m.bounty!.pickupAtTick;
    expect(BountyEngine.ticksToPickup(m, 100)).toBe(at - 100);
    expect(BountyEngine.ticksToPickup(m, at)).toBe(0);
    expect(BountyEngine.ticksToPickup(m, at + 500)).toBe(0);
  });

  it('is due only once the window closes', () => {
    const m = build({ currentTick: 0 });
    const at = m.bounty!.pickupAtTick;
    expect(BountyEngine.isDue(m, at - 1)).toBe(false);
    expect(BountyEngine.isDue(m, at)).toBe(true);
  });

  it('reports no countdown for an ordinary contract', () => {
    const plain = { ...build(), bounty: undefined } as Mission;
    expect(BountyEngine.ticksToPickup(plain, 5)).toBe(0);
    expect(BountyEngine.isDue(plain, 99999)).toBe(false);
  });

  it('is open until somebody takes it', () => {
    const m = build();
    expect(BountyEngine.isOpen(m)).toBe(true);
    const taken: Mission = { ...m, bounty: { ...m.bounty!, takenBy: 'GHOST_7' } };
    expect(BountyEngine.isOpen(taken)).toBe(false);
  });

  it('is not open once resolved', () => {
    const m = build();
    expect(BountyEngine.isOpen({ ...m, completed: true })).toBe(false);
    expect(BountyEngine.isOpen({ ...m, failed: true })).toBe(false);
  });

  it('recognises a bounty, and only a bounty, as being about the player', () => {
    expect(BountyEngine.isAboutPlayer(build())).toBe(true);
    const plain = { ...build(), bounty: undefined } as Mission;
    expect(BountyEngine.isAboutPlayer(plain)).toBe(false);
  });
});

describe('BountyEngine — visibility on the board', () => {
  it('ignores the tier gate entirely — a warning must not be hidden by rating', () => {
    // A sec-5 bank posting a bounty on a tier-1 rookie is exactly the case where
    // suppressing the listing would be worst.
    const m = build({ securityLevel: 5 });
    const shown = MissionEngine.getAvailableMissions([m], 0, false);
    expect(shown).toHaveLength(1);
  });

  it('still hides a resolved bounty', () => {
    const m = build();
    expect(
      MissionEngine.getAvailableMissions([{ ...m, completed: true }], 0, false),
    ).toHaveLength(0);
    expect(
      MissionEngine.getAvailableMissions([{ ...m, failed: true }], 0, false),
    ).toHaveLength(0);
  });

  it('does not change the gate for ordinary contracts', () => {
    const plain = { ...build(), bounty: undefined, securityLevel: 5 } as Mission;
    expect(MissionEngine.getAvailableMissions([plain], 0, false)).toHaveLength(0);
  });
});
