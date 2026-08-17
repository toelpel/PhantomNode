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
 * Sections 5 and 6 were added ahead of the judgement pass (#325), because two
 * of its four questions turned out to be measurable after all. REACHABILITY is
 * not OCCUPANCY: a rung a career flies over in one contract is reachable and
 * unworn, and a career that settles on one name for most of its length has a
 * ladder that has stopped telling it anything. And a table's dynamic range can
 * miss a ladder's resolution from BOTH sides at once — a verb that moves you
 * more than a whole rung makes the standing twitch, one that needs a dozen
 * contracts to register makes the work invisible.
 *
 * What it still CANNOT answer is whether the table reads as a politics rather
 * than a score with adjectives. That is #325, and it is HITL for that reason.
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
  careerTrace,
  type CareerTrace,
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

// ── 5. Where does a career LIVE? ────────────────────────────────────────────

/**
 * Reachability and occupancy are different questions.
 *
 * Section 2 asks whether a career can REACH each end, and the answer has been
 * yes since the rebuild. This asks where a career SITS — and it is allowed to
 * saturate, unlike the employer comparison in section 3, because saturation is
 * precisely what it is measuring.
 *
 * A rung that every career flies over is a name nobody wears. And a career that
 * finishes pinned to a bound is on an axis that has stopped responding to what
 * the player does, which is the specific way a reputation stops reading as a
 * reputation and starts reading as a score that has finished counting.
 */
function reportOccupancy(): void {
  rule('5 · WHERE A CAREER LIVES');
  const jobs = 100;

  // The distinction that makes this section honest, and the FOURTH time this
  // audit has had to draw it. A pure pool — a hundred contracts of nothing but
  // corporate-facing work — is a REACHABILITY PROBE (section 2), not a career
  // anybody plays, and it saturates by construction: with no negative verb in
  // the pool the value can only climb. Flagging on it reports the probe's
  // design as the ladder's defect. Only the weighted mixes are careers, and
  // only careers are judged.
  const CAREERS: [string, MissionType[], Faction][] = [
    ['declines the ugliest', SELECTIVE_VERBS, 'independent'],
    ['declines the ugliest · VANCE', SELECTIVE_VERBS, 'vance'],
    ['takes everything', VERBS, 'independent'],
    ['takes everything · VANCE', VERBS, 'vance'],
  ];
  const PROBES: [string, MissionType[], Faction][] = [
    ['(probe) corporate-facing only', ADMIRED_VERBS, 'independent'],
    ['(probe) against people only', HARMFUL_VERBS, 'independent'],
  ];

  interface Row {
    label: string;
    trace: CareerTrace;
    pinned: number;
    firstPin: number;
    lost: number;
    longestOnOneRung: number;
    rungs: Set<number>;
    judged: boolean;
  }

  const measure = (label: string, t: CareerTrace, judged: boolean): Row => {
    const atBound = (v: number) => v === ETHICS_MIN || v === ETHICS_MAX;
    const intended = t.intended.reduce((a, b) => a + Math.abs(b), 0);
    const applied = t.applied.reduce((a, b) => a + Math.abs(b), 0);
    // The identity question, measured: how long does the NAME hold? A value
    // that moves inside one band is still responsive — the player just never
    // hears about it, because the rung is all the game ever says out loud.
    let longest = 0;
    let run = 0;
    let prev = -1;
    for (const v of t.values) {
      const r = EthicsEngine.rungIndexFor(v);
      run = r === prev ? run + 1 : 1;
      prev = r;
      if (run > longest) longest = run;
    }
    return {
      label,
      trace: t,
      pinned: t.values.filter(atBound).length / Math.max(1, t.values.length),
      firstPin: t.values.findIndex(atBound),
      lost: intended === 0 ? 0 : 1 - applied / intended,
      longestOnOneRung: longest / Math.max(1, t.values.length),
      rungs: new Set(t.values.map((v) => EthicsEngine.rungIndexFor(v))),
      judged,
    };
  };

  const rows: Row[] = [];
  for (const [name, pool, faction] of CAREERS) {
    for (const tier of [1, 3, 5]) {
      rows.push(measure(`${name} · t${tier}`, careerTrace(pool, tier, faction, jobs), true));
    }
  }
  for (const [name, pool, faction] of PROBES) {
    rows.push(measure(`${name}`, careerTrace(pool, 3, faction, jobs), false));
  }

  console.log(
    pad('career', 34) + pad('pinned', 9) + pad('1st pin', 9) + pad('lost', 8) +
      pad('one name for', 14) + 'rungs sat on',
  );
  for (const r of rows) {
    console.log(
      pad(r.label, 34) +
        pad(pct(r.pinned), 9) +
        pad(r.firstPin < 0 ? '—' : `#${r.firstPin + 1}`, 9) +
        pad(pct(r.lost), 8) +
        pad(pct(r.longestOnOneRung), 14) +
        `${r.rungs.size}/${EthicsEngine.ETHICS_RUNGS.length}`,
    );
  }

  // Dwell per rung for the two careers a real player is most likely to have.
  const shown = rows.filter((r) => r.judged && r.label.endsWith('t3'));
  console.log('\nContracts spent on each rung (— = never sat there):\n');
  console.log(pad('rung', 22) + shown.map((r) => pad(r.label.slice(0, 17), 19)).join(''));
  for (let i = EthicsEngine.ETHICS_RUNGS.length - 1; i >= 0; i--) {
    const cells = shown.map((r) => {
      const n = r.trace.values.filter((v) => EthicsEngine.rungIndexFor(v) === i).length;
      const bar = n > jobs * 0.3 ? ' ████' : n > 4 ? ' ██' : n > 0 ? ' ▪' : '';
      return pad(n === 0 ? '—' : `${n}${bar}`, 19);
    });
    console.log(pad(EthicsEngine.ETHICS_RUNGS[i]!, 22) + cells.join(''));
  }

  console.log(
    '\npinned       = contracts spent AT a bound, where more of the same registers nothing' +
      '\nlost         = share of what the career did that the clamp absorbed' +
      '\none name for = longest unbroken stretch under a single rung — the value can still' +
      '\n               be moving inside the band, but the NAME is all the game says out loud',
  );

  const judged = rows.filter((r) => r.judged);
  const occupied = new Set<number>();
  judged.forEach((r) => r.rungs.forEach((i) => occupied.add(i)));
  const never = EthicsEngine.ETHICS_RUNGS.map((_, i) => i).filter((i) => !occupied.has(i));
  if (never.length > 0) {
    flag(
      'low',
      'RUNG-NEVER-WORN',
      `No career sits on: ${never.map((i) => EthicsEngine.ETHICS_RUNGS[i]).join(', ')}. A name nobody wears is decoration.`,
    );
  }

  const worstPin = Math.max(...judged.map((r) => r.pinned));
  if (worstPin > 0.5) {
    flag(
      'high',
      'AXIS-INERT',
      `A career spends ${pct(worstPin)} of its contracts pinned to a bound. An axis that has stopped responding is a score that has finished counting.`,
    );
  }
  const worstLost = Math.max(...judged.map((r) => r.lost));
  if (worstLost > 0.25) {
    flag(
      'medium',
      'WORK-UNREGISTERED',
      `${pct(worstLost)} of what a career does never registers — the clamp absorbs it. The player is still choosing; the axis has stopped hearing them.`,
    );
  }
  const stuck = judged.filter((r) => r.longestOnOneRung > 0.7);
  if (stuck.length > 0) {
    flag(
      'low',
      'ONE-NAME-CAREER',
      `${stuck.map((r) => r.label).join('; ')} — carries a single name for over 70% of the run. The value still moves inside the band, but the rung is all the game says out loud, so for that playthrough the ladder stops being information.`,
    );
  }
}

// ── 6. What does ONE contract move? ─────────────────────────────────────────

/**
 * The ladder's resolution against the table's dynamic range.
 *
 * Two failures live here and they are opposites, so a single "is it stable?"
 * question cannot find both: a verb that moves you more than a whole rung makes
 * the standing a readout that twitches, and a verb that needs a dozen contracts
 * to move you at all makes most of the work invisible. With eleven rungs over a
 * fixed clamp, both can be true of the same table at once.
 */
function reportResolution(): void {
  rule('6 · WHAT ONE CONTRACT MOVES');
  const band = (ETHICS_MAX - ETHICS_MIN) / EthicsEngine.ETHICS_RUNGS.length;
  console.log(`one rung is ${band.toFixed(1)} wide\n`);
  console.log(
    pad('verb', 20) + pad('independent', 26) + 'for HELIX/VANCE',
  );
  const describe = (d: number) => {
    const r = Math.abs(d) / band;
    return r >= 1
      ? `${r.toFixed(2)} rungs in one job`
      : `${Math.ceil(band / Math.abs(d))} jobs per rung`;
  };
  const sorted = [...VERBS].sort((a, b) => ETHICS_DELTA[b] - ETHICS_DELTA[a]);
  for (const v of sorted) {
    console.log(
      pad(v, 20) +
        pad(describe(EthicsEngine.deltaFor(v, 'independent')), 26) +
        describe(EthicsEngine.deltaFor(v, 'vance')),
    );
  }

  // Responsiveness at the ends: at a bound, how much of an act is absorbed?
  console.log('\nAt the ends, what still registers:\n');
  for (const [where, at] of [
    ['pinned at the top', ETHICS_MAX],
    ['pinned at the bottom', ETHICS_MIN],
  ] as const) {
    const dead = VERBS.filter(
      (v) => EthicsEngine.clamp(at + EthicsEngine.deltaFor(v, 'independent')) === at,
    );
    console.log(
      pad(where, 22) + `${VERBS.length - dead.length}/${VERBS.length} verbs still move you`,
    );
  }

  const violent = VERBS.filter(
    (v) => Math.abs(EthicsEngine.deltaFor(v, 'vance')) >= band * 2,
  );
  if (violent.length > 0) {
    flag(
      'low',
      'TWO-RUNG-SWING',
      `${violent.join(', ')} moves you two full rungs in a single contract. Deliberate for the worst verbs in the catalogue — but it is the ceiling on how stable the ladder can feel.`,
    );
  }
  const invisible = VERBS.filter(
    (v) => Math.abs(EthicsEngine.deltaFor(v, 'independent')) * 8 < band,
  );
  if (invisible.length > 0) {
    flag(
      'low',
      'BELOW-RESOLUTION',
      `${invisible.join(', ')} needs more than eight contracts to move you one rung. Work the player is choosing to do that the ladder barely hears.`,
    );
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
reportOccupancy();
reportResolution();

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
