/**
 * Reachability audit for the underground standing (#320, PRD #319).
 *
 * The axis is invisible until the ladder is named (#321), so this is the only
 * way to demonstrate the rebuild at all — and the only way to answer the
 * question that killed the first version: can a real career actually reach
 * every part of the scale, or does it collapse to one end?
 *
 * Before the rebuild: 13 of 14 verbs negative, mean −8.6 per contract, a
 * 200-contract career at −1,625, unbounded. Every rung above the bottom was
 * unreachable. This exists so that cannot happen again unnoticed.
 *
 * What it CANNOT answer is whether the table reads as a politics rather than a
 * score with adjectives. That is #325, and it is HITL for that reason.
 *
 *   npm run audit:ethics
 *
 * Dev-only. Never bundled.
 */

import { EthicsEngine, ETHICS_DELTA, ETHICS_MIN, ETHICS_MAX } from '../src/engine/EthicsEngine';
import { weightFor } from '../src/data/missionCurriculum';
import type { Faction, MissionType } from '../src/types/game';

const VERBS = Object.keys(ETHICS_DELTA) as MissionType[];
const pad = (s: string, n: number) => s.padEnd(n);
const pct = (n: number) => (n * 100).toFixed(0) + '%';

interface Finding {
  severity: 'high' | 'medium' | 'low';
  code: string;
  detail: string;
}
const findings: Finding[] = [];
const flag = (s: Finding['severity'], code: string, detail: string) =>
  findings.push({ severity: s, code, detail });

function rule(t: string): void {
  console.log('\n' + t);
  console.log('─'.repeat(Math.max(62, t.length)));
}

/** Walk a career of `jobs` contracts drawn from `pool`, under `faction`. */
function career(pool: MissionType[], faction: Faction, jobs: number): number {
  let e = 0;
  for (let i = 0; i < jobs; i++) {
    e = EthicsEngine.clamp(e + EthicsEngine.deltaFor(pool[i % pool.length]!, faction));
  }
  return e;
}

/**
 * A career drawn from the distribution the game ACTUALLY deals, interleaved.
 *
 * Two corrections live in this function, both found by disbelieving its own
 * output:
 *
 * 1. The first version drew every verb equally often, which over-represents
 *    `frame_user` and `mark_deceased` — rare, late contracts — and measured a
 *    career nobody plays. It now draws from `weightFor`, the same table
 *    `MissionEngine.pickWeightedType` deals from.
 *
 * 2. The second version walked that distribution in PROPORTION, which plays
 *    the verbs in blocks: every steal_file, then every phish. With a clamped
 *    axis the order matters — a block of negatives hits the floor and throws
 *    away the surplus that the positives would have offset. Contracts arrive
 *    mixed, so the walk interleaves by largest remaining quota.
 *
 * Deterministic either way, so the report cannot flatter itself by luck.
 */
function careerFrom(
  pool: MissionType[],
  tier: number,
  faction: Faction,
  jobs: number,
): number {
  const weights = pool.map((v) => Math.max(0, weightFor(v, tier)));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;
  const quota = weights.map((w) => (w / total) * jobs);
  const taken = pool.map(() => 0);
  let e = 0;
  for (let i = 0; i < jobs; i++) {
    // Largest remaining quota wins the slot — a deterministic interleave.
    let best = 0;
    for (let k = 1; k < pool.length; k++) {
      if (quota[k]! - taken[k]! > quota[best]! - taken[best]!) best = k;
    }
    taken[best]!++;
    e = EthicsEngine.clamp(e + EthicsEngine.deltaFor(pool[best]!, faction));
  }
  return e;
}

const realisticCareer = (tier: number, faction: Faction, jobs: number) =>
  careerFrom(VERBS, tier, faction, jobs);
const selectiveCareer = (
  tier: number,
  faction: Faction,
  jobs: number,
  pool: MissionType[],
) => careerFrom(pool, tier, faction, jobs);

// ── 1. The table ────────────────────────────────────────────────────────────

function reportTable(): void {
  rule('1 · WHAT EACH VERB SAYS ABOUT YOU');
  const sorted = [...VERBS].sort((a, b) => ETHICS_DELTA[b] - ETHICS_DELTA[a]);
  console.log(pad('verb', 20) + pad('independent', 14) + pad('for HELIX/VANCE', 18) + 'shift');
  for (const v of sorted) {
    const free = EthicsEngine.deltaFor(v, 'independent');
    const corp = EthicsEngine.deltaFor(v, 'vance');
    console.log(
      pad(v, 20) + pad(String(free), 14) + pad(String(corp), 18) +
        (corp === free ? '—' : `${corp - free > 0 ? '+' : ''}${corp - free}`),
    );
  }

  const vals = VERBS.map((v) => ETHICS_DELTA[v]);
  const ups = vals.filter((n) => n > 0).length;
  console.log(
    `\npositive ${ups}/${VERBS.length} · mean ${(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)} per contract`,
  );
  if (ups < 3) {
    flag('high', 'NO-WAY-UP', `Only ${ups} of ${VERBS.length} verbs can raise the standing. This is the shape the rebuild existed to fix.`);
  }
}

// ── 2. Can a career reach both ends? ────────────────────────────────────────

function reportReach(): void {
  rule('2 · WHERE A CAREER LANDS');
  const ADMIRED = VERBS.filter((v) => ETHICS_DELTA[v] > 0);
  const NASTY = VERBS.filter((v) => ETHICS_DELTA[v] < 0);
  const profiles: [string, MissionType[]][] = [
    ['corporate-facing work only', ADMIRED],
    ['work against people only', NASTY],
    ['everything, mixed', VERBS],
    ['the opening verb only (steal_file)', ['steal_file']],
  ];
  console.log(pad('profile', 36) + pad('employer', 14) + pad('20 jobs', 10) + '100 jobs');
  for (const [name, pool] of profiles) {
    for (const f of ['independent', 'vance'] as Faction[]) {
      console.log(
        pad(name, 36) + pad(f, 14) + pad(String(career(pool, f, 20)), 10) + String(career(pool, f, 100)),
      );
    }
  }

  const top = career(ADMIRED, 'independent', 100);
  const bottom = career(NASTY, 'independent', 100);
  if (top < ETHICS_MAX) {
    flag('high', 'TOP-UNREACHABLE', `A hundred contracts of nothing but corporate-facing work reaches ${top}, short of ${ETHICS_MAX}. The top of the ladder is decoration.`);
  }
  if (bottom > ETHICS_MIN) {
    flag('high', 'BOTTOM-UNREACHABLE', `A hundred contracts of nothing but work against people reaches ${bottom}, short of ${ETHICS_MIN}.`);
  }
  console.log('\nAgainst the distribution the game actually deals:\n');
  console.log(pad('tier', 8) + pad('independent', 14) + 'for VANCE');
  for (const tier of [1, 3, 5]) {
    console.log(
      pad(String(tier), 8) +
        pad(String(realisticCareer(tier, 'independent', 100)), 14) +
        String(realisticCareer(tier, 'vance', 100)),
    );
  }
  // A player who ACCEPTS EVERYTHING, including framing innocents and turning
  // operators in, landing at the bottom is the correct outcome — that is what
  // the table says those acts mean. The rows above are context, not a verdict.
  //
  // The ladder is about CHOICE, so the profile worth judging is somebody who
  // declines the ugliest work. If a selective player cannot climb, the ladder
  // is one-sided no matter how the table reads. (This is the third threshold in
  // this audit that had to be corrected rather than obeyed — each time because
  // the metric was asking a question the design had not agreed to.)
  const SELECTIVE = VERBS.filter(
    (v) => ETHICS_DELTA[v] > 0 || ETHICS_DELTA[v] >= -6,
  );
  console.log('\nA player who declines the ugliest work:\n');
  console.log(pad('tier', 8) + pad('independent', 14) + 'for VANCE');
  for (const tier of [1, 3, 5]) {
    console.log(
      pad(String(tier), 8) +
        pad(String(selectiveCareer(tier, 'independent', 100, SELECTIVE)), 14) +
        String(selectiveCareer(tier, 'vance', 100, SELECTIVE)),
    );
  }
  const chooser = selectiveCareer(3, 'independent', 100, SELECTIVE);
  if (chooser <= 0) {
    flag(
      'high',
      'CHOICE-CANNOT-CLIMB',
      `A player who declines work against people still lands at ${chooser}. If choosing well cannot raise the standing, the ladder only measures how much harm you did and the top is unreachable in practice.`,
    );
  }
}

// ── 3. What the employer costs you ──────────────────────────────────────────

function reportEmployer(): void {
  rule('3 · WHAT TAKING CORPORATE WORK COSTS');
  const ADMIRED = VERBS.filter((v) => ETHICS_DELTA[v] > 0);
  // Measured BELOW the clamp on purpose. At forty contracts both careers are
  // pinned to +100 and read as identical, which had this audit reporting the
  // multiplier as inert when it was working perfectly — a saturating sample
  // measures the ceiling, not the effect.
  const jobs = 8;
  const free = career(ADMIRED, 'independent', jobs);
  const corp = career(ADMIRED, 'vance', jobs);
  console.log(
    `${jobs} corporate-facing contracts, run independently: ${free}\n` +
      `The same ${jobs}, run for VANCE:                        ${corp}\n` +
      `\nThe scene discounts the same work by ${pct(1 - corp / (free || 1))} because you had a paymaster.`,
  );
  if (free >= ETHICS_MAX || corp >= ETHICS_MAX) {
    flag(
      'medium',
      'SAMPLE-SATURATES',
      'The employer comparison is taken at the clamp, where every career reads the same. Shorten it.',
    );
  } else if (corp >= free) {
    flag('high', 'EMPLOYER-INERT', 'Working for a corporation costs nothing. The multiplier is not doing its job.');
  }
}

// ── Report ──────────────────────────────────────────────────────────────────

console.log('PHANTOM NODE — UNDERGROUND STANDING AUDIT');
console.log(
  `bounds ${ETHICS_MIN}..${ETHICS_MAX} · corporate credit ×${EthicsEngine.CORPORATE_CREDIT_SCALE} · corporate damage ×${EthicsEngine.CORPORATE_DAMAGE_SCALE}`,
);
reportTable();
reportReach();
reportEmployer();

rule('FINDINGS');
const order = { high: 0, medium: 1, low: 2 } as const;
findings.sort((a, b) => order[a.severity] - order[b.severity]);
for (const f of findings) console.log(`[${f.severity.toUpperCase()}] ${f.code}\n    ${f.detail}\n`);
console.log(
  `${findings.filter((f) => f.severity === 'high').length} high · ` +
    `${findings.filter((f) => f.severity === 'medium').length} medium · ` +
    `${findings.filter((f) => f.severity === 'low').length} low`,
);
console.log(
  '\nWhat this cannot tell you: whether the table reads as a politics or as a\n' +
    'score with adjectives. That is #325, and it is HITL for that reason.',
);
