import { EthicsEngine, ETHICS_DELTA } from './EthicsEngine';
import { weightFor } from '../data/missionCurriculum';
import type { Faction, MissionType } from '../types/game';

/**
 * Careers, walked — the measuring instrument for the underground standing.
 *
 * Pure and deliberately **not part of the game**: nothing under `components/`
 * or `store/` imports this, so it never reaches a bundle. It exists because two
 * different things need to ask the same question — `npm run audit:ethics`
 * reports where a career lands, and the test suite asserts that both ends of
 * the ladder (and both branches of the season finale) are reachable from a
 * career somebody might actually play rather than from a constructed value.
 *
 * It was extracted from the audit rather than written fresh, because the audit
 * corrected itself three times before this shape was right, and a second
 * hand-rolled walk in the test suite would have to learn the same three lessons
 * again:
 *
 * 1. **Draw from the weights the game deals.** A uniform draw over-represents
 *    `frame_user` and `mark_deceased` — rare, late contracts — and measures a
 *    career nobody plays.
 * 2. **Interleave, do not walk in proportion.** Walking the distribution in
 *    proportion plays the verbs in blocks: every `steal_file`, then every
 *    `phish`. With a clamped axis the order matters, because a block of
 *    negatives hits the floor and throws away the surplus the positives would
 *    have offset. Contracts arrive mixed.
 * 3. **Do not sample at the clamp.** Both employers read identical once a
 *    career is pinned to a bound; a saturating sample measures the ceiling, not
 *    the effect.
 *
 * Deterministic — no RNG — so neither the report nor the suite can flatter
 * itself by luck.
 */

export const ALL_VERBS = Object.keys(ETHICS_DELTA) as MissionType[];

/** Acts the scene respects: struck at a corporation rather than at a person. */
export const ADMIRED_VERBS = ALL_VERBS.filter((v) => ETHICS_DELTA[v] > 0);

/** Acts against a person's life. */
export const HARMFUL_VERBS = ALL_VERBS.filter((v) => ETHICS_DELTA[v] < 0);

/**
 * What a player who declines the ugliest work will take.
 *
 * The ladder is about choice, so this — not the take-everything profile — is
 * the career worth judging a threshold against.
 */
export const SELECTIVE_VERBS = ALL_VERBS.filter(
  (v) => ETHICS_DELTA[v] > 0 || ETHICS_DELTA[v] >= -6,
);

/** Walk `jobs` contracts cycling through `pool`, under one employer. */
export function career(pool: MissionType[], faction: Faction, jobs: number): number {
  let e = 0;
  for (let i = 0; i < jobs; i++) {
    e = EthicsEngine.clamp(e + EthicsEngine.deltaFor(pool[i % pool.length]!, faction));
  }
  return e;
}

/**
 * A career, contract by contract.
 *
 * The endpoint alone cannot answer where a career LIVES — and "where it ends"
 * and "where it spends its time" are different questions with different
 * failure modes. A ladder whose every plausible career finishes pinned to a
 * bound has reachable rungs and unoccupied ones, and an axis sitting on a bound
 * stops responding to what you do, which is the specific way a reputation stops
 * reading as a reputation.
 *
 * `intended` is what each contract would have shifted; `applied` is what it
 * actually shifted after the clamp. The gap between them is work the axis threw
 * away.
 */
export interface CareerTrace {
  /** The verb taken for each contract, in order. */
  verbs: MissionType[];
  /** The standing after each contract. */
  values: number[];
  /** What each contract would have shifted, before the clamp. */
  intended: number[];
  /** What each contract actually shifted, after the clamp. */
  applied: number[];
}

/**
 * Walk `jobs` contracts drawn from `pool` at the frequencies `MissionEngine`
 * actually deals them at `tier`, interleaved by largest remaining quota.
 *
 * The single walk in this file — `careerFrom` reads its last value rather than
 * repeating the loop, so the endpoint report and the occupancy report can never
 * be measuring two subtly different careers.
 */
export function careerTrace(
  pool: MissionType[],
  tier: number,
  faction: Faction,
  jobs: number,
): CareerTrace {
  const trace: CareerTrace = { verbs: [], values: [], intended: [], applied: [] };
  const weights = pool.map((v) => Math.max(0, weightFor(v, tier)));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return trace;
  const quota = weights.map((w) => (w / total) * jobs);
  const taken = pool.map(() => 0);
  let e = 0;
  for (let i = 0; i < jobs; i++) {
    let best = 0;
    for (let k = 1; k < pool.length; k++) {
      if (quota[k]! - taken[k]! > quota[best]! - taken[best]!) best = k;
    }
    taken[best]!++;
    const verb = pool[best]!;
    const delta = EthicsEngine.deltaFor(verb, faction);
    const next = EthicsEngine.clamp(e + delta);
    trace.verbs.push(verb);
    trace.intended.push(delta);
    trace.applied.push(next - e);
    trace.values.push(next);
    e = next;
  }
  return trace;
}

export function careerFrom(
  pool: MissionType[],
  tier: number,
  faction: Faction,
  jobs: number,
): number {
  const values = careerTrace(pool, tier, faction, jobs).values;
  return values.length > 0 ? values[values.length - 1]! : 0;
}

/** A career that takes every contract the board offers. */
export const takeEverything = (tier: number, faction: Faction, jobs = 100) =>
  careerFrom(ALL_VERBS, tier, faction, jobs);

/** A career that declines the work aimed at people. */
export const declineTheUgliest = (tier: number, faction: Faction, jobs = 100) =>
  careerFrom(SELECTIVE_VERBS, tier, faction, jobs);
