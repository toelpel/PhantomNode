import { describe, it, expect } from 'vitest';
import {
  EthicsEngine, ETHICS_DELTA, ETHICS_MIN, ETHICS_MAX, ETHICS_RUNGS, NEUTRAL_RUNG_INDEX,
} from './EthicsEngine';
import type { Faction, MissionType } from '../types/game';

/**
 * The underground standing (#320). These assert SIGNS, ordering and bounds —
 * never figures. The numbers encode a politics and are expected to be argued
 * with in the judgement pass (#325); a suite that pinned them would turn red
 * on every such argument and teach the next reader to edit assertions instead
 * of thinking.
 */

/** Every verb, listed rather than derived — a union cannot be enumerated. */
const EVERY_VERB: Record<MissionType, true> = {
  steal_file: true, delete_record: true, plant_evidence: true,
  bank_transfer: true, sabotage: true, trace_hacker: true, phish: true,
  lan_infil: true, trace_transfer: true, clear_record: true,
  boost_transcript: true, mark_deceased: true, resurrect: true,
  frame_user: true,
};
const VERBS = Object.keys(EVERY_VERB) as MissionType[];

/** What the fiction says the scene respects, and what it does not. */
const ADMIRED: MissionType[] = ['sabotage', 'bank_transfer', 'steal_file', 'lan_infil'];
const AGAINST_A_PERSON: MissionType[] = [
  'delete_record', 'clear_record', 'boost_transcript', 'resurrect',
  'trace_transfer', 'phish', 'mark_deceased', 'plant_evidence',
  'trace_hacker', 'frame_user',
];

describe('EthicsEngine — the verb table is a politics', () => {
  it('weighs every verb', () => {
    for (const v of VERBS) expect(ETHICS_DELTA[v]).toBeDefined();
    expect(Object.keys(ETHICS_DELTA)).toHaveLength(VERBS.length);
  });

  it('classifies every verb as admired or against a person, with no verb in both', () => {
    // Guards the table against a verb being added with no stated position.
    expect([...ADMIRED, ...AGAINST_A_PERSON].sort()).toEqual([...VERBS].sort());
  });

  it.each(ADMIRED)('%s counts for you — striking a corporation is the way up', (v) => {
    expect(ETHICS_DELTA[v]).toBeGreaterThan(0);
  });

  it.each(AGAINST_A_PERSON)('%s counts against you', (v) => {
    expect(ETHICS_DELTA[v]).toBeLessThan(0);
  });

  it('has a way up at all — the defect this rebuild exists for', () => {
    // The previous table had 1 positive verb in 14 and a mean of −8.6, so the
    // axis could only fall and every rung above the bottom was unreachable.
    const vals = VERBS.map((v) => ETHICS_DELTA[v]);
    expect(vals.filter((n) => n > 0).length).toBeGreaterThanOrEqual(3);
    expect(vals.reduce((a, b) => a + b, 0) / vals.length).toBeGreaterThan(-8.6);
  });

  it('ranks betraying an operator and framing an innocent as the worst acts', () => {
    const worst = Math.min(...VERBS.map((v) => ETHICS_DELTA[v]));
    expect(ETHICS_DELTA.frame_user).toBe(worst);
    for (const v of VERBS) {
      if (v === 'frame_user' || v === 'trace_hacker') continue;
      expect(ETHICS_DELTA.trace_hacker).toBeLessThan(ETHICS_DELTA[v]);
    }
  });
});

describe('EthicsEngine — who benefits scales what it is worth', () => {
  const CORP: Faction[] = ['helix', 'vance'];
  const FREE: Faction[] = ['independent', 'neutral'];

  it.each(FREE)('%s work counts exactly as written', (f) => {
    for (const v of VERBS) expect(EthicsEngine.deltaFor(v, f)).toBe(ETHICS_DELTA[v]);
  });

  it.each(CORP)('%s cuts the credit for a good act', (f) => {
    for (const v of ADMIRED) {
      expect(EthicsEngine.deltaFor(v, f)).toBeLessThan(ETHICS_DELTA[v]);
    }
  });

  it.each(CORP)('%s amplifies the damage of a bad act', (f) => {
    for (const v of AGAINST_A_PERSON) {
      expect(EthicsEngine.deltaFor(v, f)).toBeLessThan(ETHICS_DELTA[v]);
    }
  });

  it('never flips a sign — a corporation cannot make a bad act good', () => {
    for (const v of VERBS) {
      for (const f of [...CORP, ...FREE]) {
        expect(Math.sign(EthicsEngine.deltaFor(v, f))).toBe(Math.sign(ETHICS_DELTA[v]));
      }
    }
  });

  it('never scales an act to nothing', () => {
    // Rounding away from zero, so a halved credit is still a credit.
    for (const v of VERBS) {
      for (const f of CORP) expect(EthicsEngine.deltaFor(v, f)).not.toBe(0);
    }
  });

  it('pays nothing for merely staying independent', () => {
    // There is no verb-free credit: the way up is the acts. A per-contract
    // bonus for being unaligned would make standing a function of time played.
    expect(EthicsEngine.deltaFor('steal_file', 'independent')).toBe(ETHICS_DELTA.steal_file);
    expect(EthicsEngine.deltaFor('steal_file', 'neutral')).toBe(ETHICS_DELTA.steal_file);
  });

  it('defaults to the unscaled baseline when no employer is given', () => {
    for (const v of VERBS) expect(EthicsEngine.deltaFor(v)).toBe(ETHICS_DELTA[v]);
  });
});

describe('EthicsEngine — the axis is bounded', () => {
  it('clamps both ends symmetrically', () => {
    expect(EthicsEngine.clamp(9_999)).toBe(ETHICS_MAX);
    expect(EthicsEngine.clamp(-9_999)).toBe(ETHICS_MIN);
    expect(ETHICS_MAX).toBe(-ETHICS_MIN);
  });

  it('leaves a value inside the bounds alone', () => {
    for (const n of [ETHICS_MIN, -1, 0, 1, ETHICS_MAX]) {
      expect(EthicsEngine.clamp(n)).toBe(n);
    }
  });

  it('cannot be walked past the bound by repeated application', () => {
    let e = 0;
    for (let i = 0; i < 500; i++) e = EthicsEngine.clamp(e + ETHICS_DELTA.sabotage);
    expect(e).toBe(ETHICS_MAX);
    for (let i = 0; i < 500; i++) e = EthicsEngine.clamp(e + ETHICS_DELTA.frame_user);
    expect(e).toBe(ETHICS_MIN);
  });

  it('both ends are reachable from a plausible career', () => {
    // An unreachable end makes half the ladder decoration.
    const up = Math.ceil(ETHICS_MAX / ETHICS_DELTA.sabotage);
    expect(up).toBeLessThanOrEqual(30);
    const down = Math.ceil(ETHICS_MIN / ETHICS_DELTA.frame_user);
    expect(down).toBeLessThanOrEqual(30);
  });

  it('does not mutate anything it is handed', () => {
    const before = JSON.stringify(ETHICS_DELTA);
    EthicsEngine.deltaFor('sabotage', 'vance');
    EthicsEngine.clamp(5);
    expect(JSON.stringify(ETHICS_DELTA)).toBe(before);
  });
});

describe('EthicsEngine — the ladder has names', () => {
  it('has an ordered ladder with a neutral middle a fresh identity starts on', () => {
    expect(ETHICS_RUNGS.length).toBeGreaterThanOrEqual(9);
    expect(EthicsEngine.rungIndexFor(0)).toBe(NEUTRAL_RUNG_INDEX);
  });

  it('is monotone — a higher standing never yields a lower rung', () => {
    let last = -1;
    for (let v = ETHICS_MIN; v <= ETHICS_MAX; v++) {
      const i = EthicsEngine.rungIndexFor(v);
      expect(i).toBeGreaterThanOrEqual(last);
      last = i;
    }
  });

  it('reaches every rung within the clamp — an unreachable rung is decoration', () => {
    const seen = new Set<number>();
    for (let v = ETHICS_MIN; v <= ETHICS_MAX; v++) seen.add(EthicsEngine.rungIndexFor(v));
    expect(seen.size).toBe(ETHICS_RUNGS.length);
  });

  it('names both ends and never falls off the list', () => {
    expect(EthicsEngine.rungFor(ETHICS_MIN)).toBe(ETHICS_RUNGS[0]);
    expect(EthicsEngine.rungFor(ETHICS_MAX)).toBe(ETHICS_RUNGS[ETHICS_RUNGS.length - 1]);
    // Out-of-range input is clamped rather than yielding undefined.
    expect(ETHICS_RUNGS).toContain(EthicsEngine.rungFor(9_999));
    expect(ETHICS_RUNGS).toContain(EthicsEngine.rungFor(-9_999));
  });

  it('states a worldview rather than grading performance', () => {
    // Uplink's ladder topped out at "Revolutionary" rather than "Elite", and
    // that word is why the rating meant anything. A ladder of grades would be
    // a score with adjectives — the failure #325 is there to catch.
    const top = ETHICS_RUNGS[ETHICS_RUNGS.length - 1]!.toLowerCase();
    const bottom = ETHICS_RUNGS[0]!.toLowerCase();
    for (const grade of ['elite', 'expert', 'novice', 'rank', 'level', 'tier']) {
      expect(top).not.toContain(grade);
      expect(bottom).not.toContain(grade);
    }
    expect(top).not.toBe(bottom);
  });

  it('never exposes the number through the naming path', () => {
    // The whole point of naming: the figure stays behind the curtain.
    for (const v of [ETHICS_MIN, -37, 0, 42, ETHICS_MAX]) {
      expect(EthicsEngine.rungFor(v)).not.toMatch(/\d/);
    }
  });
});
