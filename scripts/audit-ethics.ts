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

import {
  EthicsEngine,
  ETHICS_DELTA,
  ETHICS_MIN,
  ETHICS_MAX,
  CLEAN_FINALE_RUNG,
} from '../src/engine/EthicsEngine';
import {
  ALL_VERBS,
  ADMIRED_VERBS,
  HARMFUL_VERBS,
  SELECTIVE_VERBS,
  career,
  careerFrom,
} from '../src/engine/EthicsCareer';
import type { Faction, MissionType } from '../src/types/game';

const VERBS = ALL_VERBS;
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

/**
 * The walk itself lives in `engine/EthicsCareer` — pure, never bundled, and
 * shared with the test suite, so the suite asserts reachability against the
 * same instrument this report prints rather than against a second hand-rolled
 * copy that would have to relearn the three corrections recorded there.
 */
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
  const profiles: [string, MissionType[]][] = [
    ['corporate-facing work only', ADMIRED_VERBS],
    ['work against people only', HARMFUL_VERBS],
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

  const top = career(ADMIRED_VERBS, 'independent', 100);
  const bottom = career(HARMFUL_VERBS, 'independent', 100);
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
  console.log('\nA player who declines the ugliest work:\n');
  console.log(pad('tier', 8) + pad('independent', 14) + 'for VANCE');
  for (const tier of [1, 3, 5]) {
    console.log(
      pad(String(tier), 8) +
        pad(String(selectiveCareer(tier, 'independent', 100, SELECTIVE_VERBS)), 14) +
        String(selectiveCareer(tier, 'vance', 100, SELECTIVE_VERBS)),
    );
  }
  const chooser = selectiveCareer(3, 'independent', 100, SELECTIVE_VERBS);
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
  // Measured BELOW the clamp on purpose. At forty contracts both careers are
  // pinned to +100 and read as identical, which had this audit reporting the
  // multiplier as inert when it was working perfectly — a saturating sample
  // measures the ceiling, not the effect.
  const jobs = 8;
  const free = career(ADMIRED_VERBS, 'independent', jobs);
  const corp = career(ADMIRED_VERBS, 'vance', jobs);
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

// ── 4. Can the season end either way? ───────────────────────────────────────

/**
 * The finale's clean branch was dead content before #320 — `ethics >= 0` under
 * a table where nothing went up. It is a rung now (#322), and a threshold
 * nobody can pass is exactly as useless as one nobody can fail, so both sides
 * are measured against careers rather than against constructed values.
 */
function reportFinale(): void {
  rule('4 · HOW THE SEASON CAN END');
  console.log(`the clean branch asks for: ${CLEAN_FINALE_RUNG}\n`);
  console.log(pad('career', 36) + pad('tier', 8) + pad('lands on', 22) + 'ending');
  const rows: [string, MissionType[], number, Faction][] = [
    ['declines the ugliest work', SELECTIVE_VERBS, 3, 'independent'],
    ['declines the ugliest, for VANCE', SELECTIVE_VERBS, 3, 'vance'],
    ['takes everything on the board', VERBS, 3, 'independent'],
    ['corporate-facing work only', ADMIRED_VERBS, 3, 'independent'],
  ];
  let clean = 0;
  let compromised = 0;
  for (const [name, pool, tier, faction] of rows) {
    const landed = careerFrom(pool, tier, faction, 100);
    const isClean = EthicsEngine.isCleanStanding(landed);
    if (isClean) clean++;
    else compromised++;
    console.log(
      pad(name, 36) + pad(String(tier), 8) + pad(EthicsEngine.rungFor(landed), 22) +
        (isClean ? 'clean' : 'compromised'),
    );
  }
  if (clean === 0) {
    flag('high', 'FINALE-CLEAN-DEAD', `No measured career reaches ${CLEAN_FINALE_RUNG}. Half the season's ending is unreachable — the defect this threshold was rewritten to fix.`);
  }
  if (compromised === 0) {
    flag('high', 'FINALE-COMPROMISED-DEAD', 'Every measured career ends clean. A threshold nobody fails says nothing.');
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
reportFinale();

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
