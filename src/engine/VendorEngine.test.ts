import { describe, it, expect } from 'vitest';
import { VendorEngine, MIN_RUNG_FOR_VERSION } from './VendorEngine';
import {
  EthicsEngine, ETHICS_MIN, ETHICS_MAX, ETHICS_RUNGS, NEUTRAL_RUNG_INDEX,
} from './EthicsEngine';
import { SOFTWARE_CATALOG, STARTER_SOFTWARE_IDS } from '../data/software';
import type { Software } from '../types/player';

/**
 * The market reads the rung (#323). These assert the SHAPE — which end gates
 * what, that both ends buy something, that nothing gates the effect — and never
 * the figures, which are a balance question for #325.
 */

/** The lowest standing that satisfies a rung, found from the ladder itself. */
function valueAtRung(index: number): number {
  for (let v = ETHICS_MIN; v <= ETHICS_MAX; v++) {
    if (EthicsEngine.rungIndexFor(v) === index) return v;
  }
  throw new Error(`no value maps to rung ${index}`);
}

const BOTTOM = ETHICS_MIN;
const NEUTRAL = valueAtRung(NEUTRAL_RUNG_INDEX);
const TOP = ETHICS_MAX;

const byVersion = (v: number): Software[] =>
  SOFTWARE_CATALOG.filter((s) => s.version === v);

describe('VendorEngine — the fence has an opinion about you', () => {
  it('reads the rung, never the number', () => {
    // Everything inside one rung must be quoted and gated identically; if the
    // raw value leaked in, two standings on the same rung would differ.
    for (let i = 0; i < ETHICS_RUNGS.length; i++) {
      const values: number[] = [];
      for (let v = ETHICS_MIN; v <= ETHICS_MAX; v++) {
        if (EthicsEngine.rungIndexFor(v) === i) values.push(v);
      }
      const tool = SOFTWARE_CATALOG.find((s) => s.version === 4)!;
      const offers = values.map((v) => VendorEngine.offerFor(tool, v));
      expect(new Set(offers.map((o) => o.price)).size).toBe(1);
      expect(new Set(offers.map((o) => o.sellable)).size).toBe(1);
    }
  });

  it('refuses its better work at the bottom of the ladder', () => {
    const refused = SOFTWARE_CATALOG.filter(
      (s) => !VendorEngine.offerFor(s, BOTTOM).sellable,
    );
    expect(refused.length).toBeGreaterThan(0);
  });

  it('keeps something back from a merely-tolerated agent', () => {
    // The high-end gate: climbing has to buy access a newcomer does not have,
    // or the ladder is only ever a punishment.
    const atNeutral = SOFTWARE_CATALOG.filter(
      (s) => !VendorEngine.offerFor(s, NEUTRAL).sellable,
    );
    expect(atNeutral.length).toBeGreaterThan(0);
    const atTop = SOFTWARE_CATALOG.filter(
      (s) => !VendorEngine.offerFor(s, TOP).sellable,
    );
    expect(atTop).toHaveLength(0);
  });

  it('sells everything a new agent needs at the neutral rung', () => {
    // The early game must stay completable at the rung a fresh identity starts
    // on. A standing that can strand a player is a difficulty setting.
    for (const id of STARTER_SOFTWARE_IDS) {
      const tool = SOFTWARE_CATALOG.find((s) => s.id === id)!;
      expect(VendorEngine.offerFor(tool, NEUTRAL).sellable).toBe(true);
      // …and at the very bottom, too: they are the tools the job needs.
      expect(VendorEngine.offerFor(tool, BOTTOM).sellable).toBe(true);
    }
    for (const tool of [...byVersion(1), ...byVersion(2)]) {
      expect(VendorEngine.offerFor(tool, BOTTOM).sellable).toBe(true);
    }
  });

  it('never un-sells something as you climb', () => {
    // Monotone by rung: standing may only ever open doors on the way up.
    for (const tool of SOFTWARE_CATALOG) {
      let sold = false;
      for (let i = 0; i < ETHICS_RUNGS.length; i++) {
        const ok = VendorEngine.offerFor(tool, valueAtRung(i)).sellable;
        if (ok) sold = true;
        else expect(sold).toBe(false);
      }
      expect(sold).toBe(true); // every tool is reachable somewhere on the ladder
    }
  });

  it('states its reason in the vendor voice, naming what would change it', () => {
    const refused = SOFTWARE_CATALOG.find(
      (s) => !VendorEngine.offerFor(s, BOTTOM).sellable,
    )!;
    const offer = VendorEngine.offerFor(refused, BOTTOM);
    expect(offer.refusal).toBeTruthy();
    // Somebody talking, not a disabled row: names the speaker, what you are
    // called now, and the rung that would change their mind.
    expect(offer.refusal).toContain(EthicsEngine.rungFor(BOTTOM));
    expect(offer.refusal).toContain(offer.requiresRung);
    expect(offer.refusal).not.toMatch(/\d/);
  });

  it('says the same thing about the same tool every time', () => {
    // A refusal that reshuffles on every render reads as noise.
    const tool = SOFTWARE_CATALOG.find(
      (s) => !VendorEngine.offerFor(s, BOTTOM).sellable,
    )!;
    const a = VendorEngine.offerFor(tool, BOTTOM).refusal;
    const b = VendorEngine.offerFor(tool, BOTTOM).refusal;
    expect(a).toBe(b);
  });

  it('quotes a worse standing more and a better one less', () => {
    expect(VendorEngine.priceMultiplier(BOTTOM)).toBeGreaterThan(1);
    expect(VendorEngine.priceMultiplier(NEUTRAL)).toBe(1);
    expect(VendorEngine.priceMultiplier(TOP)).toBeLessThan(1);
  });

  it('is monotone in price — climbing never costs you more', () => {
    let last = Infinity;
    for (let i = 0; i < ETHICS_RUNGS.length; i++) {
      const m = VendorEngine.priceMultiplier(valueAtRung(i));
      expect(m).toBeLessThanOrEqual(last);
      last = m;
    }
  });

  it('keeps the discount far smaller than a contract payout', () => {
    // Money is the shallow half of this. A discount that competed with the
    // work would turn the ladder into an income stream.
    expect(1 - VendorEngine.priceMultiplier(TOP)).toBeLessThan(0.25);
  });

  it('never changes what a tool is, only whether you may have it', () => {
    // The SensorEngine discipline: reputation buys access, never the mechanic.
    for (const tool of SOFTWARE_CATALOG) {
      const before = JSON.stringify(tool);
      VendorEngine.offerFor(tool, BOTTOM);
      VendorEngine.offerFor(tool, TOP);
      expect(JSON.stringify(tool)).toBe(before);
    }
  });

  it('describes the price effect without a figure', () => {
    for (const v of [BOTTOM, NEUTRAL, TOP]) {
      expect(VendorEngine.priceNoteFor(v)).not.toMatch(/\d/);
      expect(VendorEngine.priceNoteFor(v)).toContain(EthicsEngine.rungFor(v));
    }
  });

  it('names every gating rung once, worst first, for a shop legend', () => {
    const ladder = VendorEngine.gateLadder();
    expect(ladder.length).toBeGreaterThanOrEqual(2);
    const indexes = ladder.map((g) => ETHICS_RUNGS.indexOf(g.rung));
    expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);
    for (const g of ladder) expect(ETHICS_RUNGS).toContain(g.rung);
  });

  it('gates by version, and every gate names a real rung', () => {
    for (const [version, rung] of Object.entries(MIN_RUNG_FOR_VERSION)) {
      if (!rung) continue;
      expect(ETHICS_RUNGS).toContain(rung);
      const tools = byVersion(Number(version));
      for (const t of tools) expect(VendorEngine.rungRequiredFor(t)).toBe(rung);
    }
  });
});
