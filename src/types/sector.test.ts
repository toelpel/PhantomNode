import { describe, it, expect } from 'vitest';
import { SECTOR_META, SECTOR_SIDE_CHANNELS, type Sector } from './sector';

const ALL_SECTORS = Object.keys(SECTOR_META) as Sector[];

describe('sector data completeness', () => {
  it('every sector has complete meta (label, glyph, accent, blurb)', () => {
    for (const s of ALL_SECTORS) {
      const meta = SECTOR_META[s];
      expect(meta.id).toBe(s);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.glyph.length).toBeGreaterThan(0);
      expect(meta.accent).toMatch(/^#[0-9a-fA-F]{3,8}$/);
      expect(meta.blurb.length).toBeGreaterThan(0);
    }
  });

  it('every sector except core has at least one side channel', () => {
    for (const s of ALL_SECTORS) {
      const channels = SECTOR_SIDE_CHANNELS[s] ?? [];
      // `core` is the undifferentiated relay; it carries a single peek channel
      // today but the contract for a real business sector is "at least one".
      expect(channels.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('every side channel has a stable id, a positive reward and a trace cost', () => {
    const seen = new Set<string>();
    for (const s of ALL_SECTORS) {
      for (const c of SECTOR_SIDE_CHANNELS[s] ?? []) {
        expect(c.id.length).toBeGreaterThan(0);
        expect(seen.has(c.id)).toBe(false); // ids are globally unique
        seen.add(c.id);
        expect(c.reward).toBeGreaterThan(0);
        expect(c.traceCost).toBeGreaterThan(0);
      }
    }
  });

  it('exposes the telecom carrier sector with PULL LOCATION and SIM-SWAP', () => {
    expect(SECTOR_META.telecom).toBeDefined();
    const ids = (SECTOR_SIDE_CHANNELS.telecom ?? []).map((c) => c.id);
    expect(ids).toContain('tel-location');
    expect(ids).toContain('tel-simswap');
  });

  it('exposes the identity provider sector with SCRAPE DIRECTORY and FORGE TOKEN', () => {
    expect(SECTOR_META.identity).toBeDefined();
    const ids = (SECTOR_SIDE_CHANNELS.identity ?? []).map((c) => c.id);
    expect(ids).toContain('idp-directory');
    expect(ids).toContain('idp-federate');
  });

  it('exposes the ICS sector with INDUCE BLACKOUT', () => {
    expect(SECTOR_META.ics).toBeDefined();
    const ids = (SECTOR_SIDE_CHANNELS.ics ?? []).map((c) => c.id);
    expect(ids).toContain('ics-blackout');
  });

  it('exposes the gambling sector with a floor-skim channel', () => {
    expect(SECTOR_META.gambling).toBeDefined();
    const ids = (SECTOR_SIDE_CHANNELS.gambling ?? []).map((c) => c.id);
    expect(ids).toContain('gam-skim');
  });

  it('exposes the aerospace sector with UPLINK PIGGYBACK', () => {
    expect(SECTOR_META.aerospace).toBeDefined();
    const ids = (SECTOR_SIDE_CHANNELS.aerospace ?? []).map((c) => c.id);
    expect(ids).toContain('aero-uplink');
  });
});
