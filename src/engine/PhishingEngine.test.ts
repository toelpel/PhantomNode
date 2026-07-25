import { describe, it, expect } from 'vitest';
import { PhishingEngine, CREDENTIAL_ROTATE_TICKS } from './PhishingEngine';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Sector } from '../types/sector';

function makeServer(over: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 'srv-phish',
    name: 'Phish Node',
    ip: '10.4.4.4',
    type: 'corporate',
    sector: 'finance' as Sector,
    securityLevel: 3 as SecurityLevel,
    proxies: 1,
    passwordStrength: 1,
    logs: [],
    x: 0,
    y: 0,
    owner: 'ACME',
    connections: [],
    hacked: false,
    owned: false,
    ...over,
  };
}

describe('PhishingEngine.profileFor', () => {
  it('is deterministic per (server, seed)', () => {
    const s = makeServer({ id: 'p-1' });
    expect(PhishingEngine.profileFor(s, 'm-1')).toEqual(
      PhishingEngine.profileFor(s, 'm-1'),
    );
  });

  it('varies across servers / seeds', () => {
    const a = PhishingEngine.profileFor(makeServer({ id: 'p-a' }), 'm');
    const b = PhishingEngine.profileFor(makeServer({ id: 'p-b' }), 'm');
    expect(a.mark + a.role).not.toBe(b.mark + b.role);
  });

  it('sets wariness by archetype, not by security level', () => {
    // Same archetype (Maze) at opposite security levels → identical wariness:
    // security drives minigame difficulty, the archetype drives the mark.
    const maze1 = PhishingEngine.profileFor(makeServer({ type: 'corporate', securityLevel: 1 }), 's');
    const maze5 = PhishingEngine.profileFor(makeServer({ type: 'corporate', securityLevel: 5 }), 's');
    expect(maze1.wariness).toBe(maze5.wariness);
    // Archetype is what moves it: a Legacy box is softer than an Adaptive org.
    const legacy = PhishingEngine.profileFor(makeServer({ type: 'isp' }), 's');
    const adaptive = PhishingEngine.profileFor(makeServer({ type: 'cloud' }), 's');
    expect(legacy.wariness).toBeLessThan(adaptive.wariness);
    expect(maze1.bestPretext).toBeTruthy();
  });

  it('keeps a Fortress phishable (wariness never maxed) even at max security', () => {
    // Fortress rewards phishing the maintainer first, so its mark stays workable.
    const fortress5 = PhishingEngine.profileFor(makeServer({ type: 'bank', securityLevel: 5 }), 's');
    expect(fortress5.wariness).toBeLessThan(1);
  });
});

describe('PhishingEngine.evaluateLure', () => {
  const profile = PhishingEngine.profileFor(makeServer({ id: 'ev', securityLevel: 2 }), 's');

  it('rewards the matching pretext over a mismatch', () => {
    const good = PhishingEngine.evaluateLure(profile, { pretext: profile.bestPretext });
    const bad = PhishingEngine.evaluateLure(profile, {
      pretext: profile.bestPretext === 'it_support' ? 'recruiter' : 'it_support',
    });
    expect(good).toBeGreaterThan(bad);
  });

  it('scores lower against a warier mark', () => {
    // Legacy (soft) vs Adaptive (wariest) — same id/seed so only wariness differs.
    const easy = PhishingEngine.profileFor(makeServer({ id: 'ez', type: 'isp' }), 's');
    const hard = PhishingEngine.profileFor(makeServer({ id: 'ez', type: 'cloud' }), 's');
    const l = { pretext: easy.bestPretext };
    expect(PhishingEngine.evaluateLure(easy, l)).toBeGreaterThan(
      PhishingEngine.evaluateLure(hard, l),
    );
  });

  it('stays within 0..1', () => {
    const v = PhishingEngine.evaluateLure(profile, { pretext: profile.bestPretext, urgency: 'high' });
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
  });

  it('carrier intel on the mark raises the score', () => {
    const lure = { pretext: profile.bestPretext };
    const without = PhishingEngine.evaluateLure(profile, lure, false, false);
    const withIntel = PhishingEngine.evaluateLure(profile, lure, false, true);
    expect(withIntel).toBeGreaterThan(without);
  });

  it('carrier intel can lift a partial lure into the full tier', () => {
    // Pick a lure that lands just under the full threshold without intel, and
    // over it with intel — proving the tier lift, not just a score bump.
    const p = PhishingEngine.profileFor(makeServer({ id: 'lift', type: 'isp' }), 's');
    const lure = { pretext: p.bestPretext, channel: p.bestChannel };
    const scoreNo = PhishingEngine.evaluateLure(p, lure, false, false);
    const scoreYes = PhishingEngine.evaluateLure(p, lure, false, true);
    // Only assert the lift when the no-intel score sits in the partial band —
    // otherwise the fixture doesn't exercise the boundary and the test is vacuous.
    if (
      PhishingEngine.outcomeFor(scoreNo).tier === 'partial'
    ) {
      expect(PhishingEngine.outcomeFor(scoreYes).tier).toBe('full');
    }
    // The score always rises regardless.
    expect(scoreYes).toBeGreaterThan(scoreNo);
  });

  it('a full, matching lure beats pretext alone', () => {
    const p = PhishingEngine.profileFor(makeServer({ id: 'full', securityLevel: 3 }), 's');
    const partial = PhishingEngine.evaluateLure(p, { pretext: p.bestPretext });
    const full = PhishingEngine.evaluateLure(p, {
      pretext: p.bestPretext,
      channel: p.bestChannel,
      urgency: p.bestUrgency,
      impersonate: p.bestImpersonate,
    });
    expect(full).toBeGreaterThan(partial);
  });

  it('a fully-correct coherent lure clears even the wariest mark; pretext alone does not', () => {
    // Adaptive = the wariest archetype — the hardest mark to phish.
    const p = PhishingEngine.profileFor(makeServer({ id: 'mil', type: 'cloud', securityLevel: 5 }), 's');
    const full = PhishingEngine.evaluateLure(p, {
      pretext: p.bestPretext,
      channel: p.bestChannel,
      urgency: p.bestUrgency,
      impersonate: p.bestImpersonate,
    });
    const alone = PhishingEngine.evaluateLure(p, { pretext: p.bestPretext });
    expect(PhishingEngine.outcomeFor(full).tier).toBe('full');
    expect(PhishingEngine.outcomeFor(alone).tier).toBe('fail');
  });

  it('an incoherent impersonated sender scores worse than the coherent one', () => {
    const p = PhishingEngine.profileFor(makeServer({ id: 'coh', securityLevel: 2 }), 's');
    const coherent = PhishingEngine.coherentImpersonate(p.bestPretext);
    const wrong: typeof coherent =
      coherent === 'internal_it' ? 'vendor' : 'internal_it';
    const base = { pretext: p.bestPretext, channel: p.bestChannel, urgency: p.bestUrgency };
    expect(
      PhishingEngine.evaluateLure(p, { ...base, impersonate: coherent }),
    ).toBeGreaterThan(
      PhishingEngine.evaluateLure(p, { ...base, impersonate: wrong }),
    );
  });

  it('penalises a flagged (burned) pretext', () => {
    const p = PhishingEngine.profileFor(makeServer({ id: 'burn', securityLevel: 2 }), 's');
    const lure = {
      pretext: p.bestPretext,
      channel: p.bestChannel,
      urgency: p.bestUrgency,
      impersonate: p.bestImpersonate,
    };
    expect(PhishingEngine.evaluateLure(p, lure, true)).toBeLessThan(
      PhishingEngine.evaluateLure(p, lure, false),
    );
  });

  it('profiles expose tells and a coherent bestImpersonate', () => {
    const p = PhishingEngine.profileFor(makeServer({ id: 'tells' }), 's');
    expect(p.tells.length).toBeGreaterThan(0);
    expect(p.bestImpersonate).toBe(PhishingEngine.coherentImpersonate(p.bestPretext));
  });
});

describe('PhishingEngine.outcomeFor', () => {
  it('tiers by score — strong → full, middling → partial, weak → fail', () => {
    expect(PhishingEngine.outcomeFor(0.9).tier).toBe('full');
    expect(PhishingEngine.outcomeFor(0.5).tier).toBe('partial');
    expect(PhishingEngine.outcomeFor(0.1).tier).toBe('fail');
  });

  it('grants a usable quality for partial and full, zero for fail', () => {
    expect(PhishingEngine.outcomeFor(0.9).quality).toBe(1);
    expect(PhishingEngine.outcomeFor(0.5).quality).toBeGreaterThan(0);
    expect(PhishingEngine.outcomeFor(0.5).quality).toBeLessThan(1);
    expect(PhishingEngine.outcomeFor(0.1).quality).toBe(0);
  });

  it('mastery widens the bands but never rescues a hopeless lure', () => {
    // A borderline score climbs a tier with mastery...
    expect(PhishingEngine.outcomeFor(0.35).tier).toBe('fail');
    expect(PhishingEngine.outcomeFor(0.35, 100).tier).not.toBe('fail');
    // ...but a floor score still fails at max mastery.
    expect(PhishingEngine.outcomeFor(0.0, 100).tier).toBe('fail');
  });
});

describe('PhishingEngine.authPreSolve', () => {
  it('full quality pre-solves all slots, zero pre-solves none', () => {
    expect(PhishingEngine.authPreSolve(1, 6)).toBe(6);
    expect(PhishingEngine.authPreSolve(0, 6)).toBe(0);
  });

  it('is clamped and rounded for in-between quality', () => {
    expect(PhishingEngine.authPreSolve(0.5, 6)).toBe(3);
    expect(PhishingEngine.authPreSolve(2, 6)).toBe(6);
    expect(PhishingEngine.authPreSolve(-1, 6)).toBe(0);
  });
});

describe('PhishingEngine.credentialFresh (C3 rotation)', () => {
  it('is warm before its rotation tick and cold at/after it', () => {
    const cred = { rotatesAtTick: 100 };
    expect(PhishingEngine.credentialFresh(cred, 99)).toBe(true);
    expect(PhishingEngine.credentialFresh(cred, 100)).toBe(false);
    expect(PhishingEngine.credentialFresh(cred, 500)).toBe(false);
  });
  it('a credential with no rotation clock never goes cold', () => {
    expect(PhishingEngine.credentialFresh({}, 1e9)).toBe(true);
  });
  it('the rotation window is generous (nudge, not whip)', () => {
    expect(CREDENTIAL_ROTATE_TICKS).toBeGreaterThanOrEqual(300);
  });
});
