import { describe, it, expect } from 'vitest';
import { ReconEngine } from './ReconEngine';
import { SentinelEngine } from './SentinelEngine';
import { WORLD_SERVERS } from '../data/servers';

const soft = WORLD_SERVERS.find((s) => s.securityLevel <= 2)!;
const hard = WORLD_SERVERS.find((s) => s.securityLevel >= 4)!;

describe('ReconEngine.tierForScanner', () => {
  it('ladders scanner level → recon tier', () => {
    expect(ReconEngine.tierForScanner(0)).toBe(0);
    expect(ReconEngine.tierForScanner(1)).toBe(1);
    expect(ReconEngine.tierForScanner(2)).toBe(1);
    expect(ReconEngine.tierForScanner(3)).toBe(2);
    expect(ReconEngine.tierForScanner(4)).toBe(3);
    expect(ReconEngine.tierForScanner(5)).toBe(3);
  });
});

describe('ReconEngine.reconFor — each tier reveals exactly its intel, no more', () => {
  it('tier 0 (no scanner) reveals nothing', () => {
    const r = ReconEngine.reconFor(hard, 0);
    expect(r.tier).toBe(0);
    expect(r.types).toBeUndefined();
    expect(r.levels).toBeUndefined();
    expect(r.live).toBeUndefined();
  });

  it('tier 1 reveals defence TYPES but no levels and no live status', () => {
    const r = ReconEngine.reconFor(hard, 1);
    expect(r.tier).toBe(1);
    expect(r.types).toBeDefined();
    expect(r.levels).toBeUndefined();
    expect(r.live).toBeUndefined();
  });

  it('tier 2 adds exact LEVELS but still no live status', () => {
    const r = ReconEngine.reconFor(hard, 3);
    expect(r.tier).toBe(2);
    expect(r.types).toBeDefined();
    expect(r.levels).toBeDefined();
    expect(r.live).toBeUndefined();
  });

  it('tier 3 adds LIVE status on top of types + levels', () => {
    const r = ReconEngine.reconFor(hard, 5);
    expect(r.tier).toBe(3);
    expect(r.types).toBeDefined();
    expect(r.levels).toBeDefined();
    expect(r.live).toBeDefined();
  });
});

describe('ReconEngine.reconFor — the revealed intel is truthful', () => {
  it('types mirror the host — proxy/auth presence, sentinel from the archetype', () => {
    const r = ReconEngine.reconFor(hard, 2);
    expect(r.types!.proxy).toBe(hard.proxies > 0);
    expect(r.types!.auth).toBe(hard.passwordStrength > 0);
    expect(r.types!.sentinel).toBe(SentinelEngine.hasSentinel(hard));
  });

  it('levels quote the exact defensive numbers', () => {
    const r = ReconEngine.reconFor(hard, 3);
    expect(r.levels).toEqual({
      proxies: hard.proxies,
      security: hard.securityLevel,
      auth: hard.passwordStrength,
    });
  });

  it('live sentinel status matches the pre-hack sentinel presence', () => {
    expect(ReconEngine.reconFor(hard, 4).live!.sentinel).toBe(
      SentinelEngine.hasSentinel(hard),
    );
    expect(ReconEngine.reconFor(soft, 4).live!.sentinel).toBe(
      SentinelEngine.hasSentinel(soft),
    );
  });
});
