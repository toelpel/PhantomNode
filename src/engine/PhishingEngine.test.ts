import { describe, it, expect } from 'vitest';
import { PhishingEngine } from './PhishingEngine';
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

  it('derives bestPretext from the (shown) role and scales wariness with security', () => {
    const low = PhishingEngine.profileFor(makeServer({ securityLevel: 1 }), 's');
    const high = PhishingEngine.profileFor(makeServer({ securityLevel: 5 }), 's');
    expect(low.wariness).toBeLessThan(high.wariness);
    expect(low.bestPretext).toBeTruthy();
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
    const easy = PhishingEngine.profileFor(makeServer({ id: 'ez', securityLevel: 1 }), 's');
    const hard = PhishingEngine.profileFor(makeServer({ id: 'ez', securityLevel: 5 }), 's');
    // same seed+id → same role/bestPretext, only wariness differs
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
});

describe('PhishingEngine.outcomeFor', () => {
  it('is binary in S1 — a strong score succeeds, a weak one fails', () => {
    expect(PhishingEngine.outcomeFor(0.9).tier).toBe('full');
    expect(PhishingEngine.outcomeFor(0.1).tier).toBe('fail');
  });

  it('mastery widens the success band but never rescues a hopeless lure', () => {
    // A borderline-low score can pass with mastery...
    expect(PhishingEngine.outcomeFor(0.4, 100).tier).toBe('full');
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
