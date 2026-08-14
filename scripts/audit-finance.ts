/**
 * Balance audit for the money-time-axis (#306, PRD #301).
 *
 * Every constant in the finance system was SET so the mechanic would run, not
 * derived from what the game actually pays. Whether upkeep creates pressure or
 * merely noise is a question about the RATIO between the bill and the income —
 * and that ratio can be computed rather than felt.
 *
 * This reports it, plus the four systems #306 says must be read together:
 * the broker's freelance resale, heat decay, the hardware curve, and the
 * economy as a whole. What it cannot answer is whether the resulting pressure
 * is FUN; that is why #306 stays HITL. It answers "is this even in range".
 *
 *   npx tsx scripts/audit-finance.ts          # current constants
 *   npx tsx scripts/audit-finance.ts sweep    # + candidate alternatives
 *
 * Dev-only. Never bundled.
 */

import { FinanceEngine, HARDWARE_AXES } from '../src/engine/FinanceEngine';
import type { PlayerHardware } from '../src/types/player';

// ── The world as the game ships it ──────────────────────────────────────────

/** The stolen board (playerStore.DEFAULT_HARDWARE, duplicated to keep this dev-only). */
const STOCK: PlayerHardware = {
  cpuSlots: 2, cpuLevel: 1, ramGb: 4, modemSpeed: 1, encryption: 1,
  scanner: 1, sensor: 0, gpu: 0, soundcard: 0, motion: 0,
};

/** A working mid-game rig — a few levels on the axes that matter in a hack. */
const MID: PlayerHardware = {
  cpuSlots: 5, cpuLevel: 4, ramGb: 32, modemSpeed: 4, encryption: 3,
  scanner: 3, sensor: 2, gpu: 2, soundcard: 1, motion: 1,
};

/** Everything at its cap. */
const MAXED: PlayerHardware = {
  cpuSlots: 12, cpuLevel: 8, ramGb: 256, modemSpeed: 8, encryption: 8,
  scanner: 5, sensor: 4, gpu: 6, soundcard: 4, motion: 3,
};

const BOARDS: [string, PlayerHardware][] = [
  ['stock', STOCK],
  ['mid', MID],
  ['maxed', MAXED],
];

const STARTING_CREDITS = 5000;

/** Heat sheds 1 per 120 ticks (gameStore.tick). Lying low from 100 is this long. */
const HEAT_DECAY_TICKS_PER_POINT = 120;

/** MissionEngine.generateProcgen: 400 + sec×1800 + rand(600), before multipliers. */
function missionPayout(securityLevel: number): number {
  return 400 + securityLevel * 1800 + 300; // mean roll
}

/**
 * Ticks a contract occupies end to end — route, breach, deed, scrub.
 *
 * `brisk` is MEASURED: a real play of the opening [REDACTED] Node contract,
 * rushed, with no looking around the host, came in at 200 ticks. It replaced
 * a 150 estimate, and the direction matters — fewer jobs per cycle means less
 * income, so the bill's share of it is HIGHER than the first draft of this
 * audit reported, not lower.
 *
 * `unhurried` remains a considered estimate rather than a measurement, and it
 * is the row the findings are judged on. Two things push real play above it,
 * both making the bill bite harder than modelled here: reading the files a
 * host actually holds (Phase 5.8's whole point), and the fact that the
 * measurement above is an EASY, low-security target. A sec-5 bank with a LAN
 * to traverse is a different order of work. So the shares reported for the mid
 * and maxed boards should be read as floors.
 */
const JOB_TICKS = { brisk: 200, unhurried: 500 };

// ── Reporting helpers ───────────────────────────────────────────────────────

const c = (n: number) => '¢' + Math.round(n).toLocaleString('en-US');
const pct = (n: number) => (n * 100).toFixed(1) + '%';
const pad = (s: string, n: number) => s.padEnd(n);

function rule(title: string): void {
  console.log('\n' + title);
  console.log('─'.repeat(Math.max(60, title.length)));
}

interface Finding {
  severity: 'high' | 'medium' | 'low';
  code: string;
  detail: string;
}
const findings: Finding[] = [];
const flag = (severity: Finding['severity'], code: string, detail: string) =>
  findings.push({ severity, code, detail });

// ── 1. What the bill actually is ────────────────────────────────────────────

function reportBills(): void {
  rule('1 · THE BILL, BY BOARD');
  console.log(pad('board', 10) + pad('upkeep/cycle', 16) + 'share of the ceiling');
  for (const [name, hw] of BOARDS) {
    const up = FinanceEngine.upkeepFor(hw);
    console.log(
      pad(name, 10) + pad(c(up), 16) + pct(up / FinanceEngine.MAX_UPKEEP),
    );
  }

  const maxedRate = FinanceEngine.upkeepFor(MAXED);
  if (maxedRate >= FinanceEngine.MAX_UPKEEP) {
    flag(
      'medium',
      'CEILING-BINDS',
      `A maxed board costs ${c(maxedRate)}, which is the MAX_UPKEEP ceiling — so the ` +
        `top of the hardware curve has no running-cost gradient at all. The last few ` +
        `upgrades are free to run, which is the opposite of the intent.`,
    );
  }
}

// ── 2. The bill against the income ──────────────────────────────────────────

function reportPressure(): void {
  rule('2 · THE BILL AGAINST WHAT THE GAME PAYS');
  const period = FinanceEngine.BILLING_PERIOD_TICKS;
  console.log(
    `A cycle is ${period} ticks (${(period / 60 / 24).toFixed(1)} in-game days, ` +
      `${((period * 0.5) / 60).toFixed(0)} real minutes at 1×, ` +
      `${((period * 0.5) / 60 / 4).toFixed(0)} at 4×).\n`,
  );
  console.log(
    pad('board', 8) + pad('sec', 5) + pad('pace', 11) + pad('jobs/cycle', 12) +
      pad('income/cycle', 15) + pad('upkeep', 10) + 'upkeep as share',
  );
  console.log('(the unhurried row is the one that is judged — see the note in the source)\n');

  for (const [name, hw] of BOARDS) {
    const up = FinanceEngine.upkeepFor(hw);
    const sec = name === 'stock' ? 1 : name === 'mid' ? 3 : 5;
    for (const [pace, ticks] of Object.entries(JOB_TICKS)) {
      const jobs = Math.floor(period / ticks);
      const income = jobs * missionPayout(sec);
      const share = up / income;
      console.log(
        pad(name, 8) + pad(String(sec), 5) + pad(pace, 11) + pad(String(jobs), 12) +
          pad(c(income), 15) + pad(c(up), 10) + pct(share),
      );
      // Judged at the UNHURRIED pace only, and that is a design position
      // rather than an oversight. A player running twenty contracts a cycle has
      // chosen a firehose of income; rent being invisible to them is a
      // consequence of that choice, not a defect in the bill. The player the
      // bill has to reach is the one poking at servers without a contract,
      // following an investigation or reading a dossier — and that is the
      // unhurried row. Flagging the brisk row too would have demanded a rate
      // that punishes exactly the exploration this game is meant to allow.
      if (pace === 'unhurried' && share < 0.02) {
        flag(
          'high',
          'NO-PRESSURE',
          `On a ${name} board at an unhurried pace the bill is ${pct(share)} of income ` +
            `(${c(up)} against ${c(income)}). A cost that small is not pressure, it is ` +
            `rounding — the player will never once choose a job because rent is due.`,
        );
      }
    }
  }
}

// ── 3. Surviving without income ─────────────────────────────────────────────

function reportRunway(): void {
  rule('3 · HOW LONG A DRY SPELL LASTS');
  console.log(
    `Starting purse is ${c(STARTING_CREDITS)} and no income at all.\n`,
  );
  console.log(pad('board', 10) + pad('cycles covered', 17) + 'ticks until the first seizure');
  for (const [name, hw] of BOARDS) {
    const up = FinanceEngine.upkeepFor(hw);
    const cycles = Math.floor(STARTING_CREDITS / up);
    // Grace runs from the first missed bill; the yard comes the cycle after.
    const seizeAt =
      (cycles + 1 + FinanceEngine.GRACE_CYCLES) * FinanceEngine.BILLING_PERIOD_TICKS;
    console.log(pad(name, 10) + pad(String(cycles), 17) + String(seizeAt));
    if (name === 'stock' && cycles > 12) {
      flag(
        'medium',
        'LONG-RUNWAY',
        `A stock board covers ${cycles} cycles on the starting purse alone — roughly ` +
          `${((cycles * FinanceEngine.BILLING_PERIOD_TICKS * 0.5) / 3600).toFixed(1)} real hours ` +
          `at 1× doing nothing. The first bill cannot bite inside a first session.`,
      );
    }
  }
}

// ── 4. What lying low now costs ─────────────────────────────────────────────

function reportHeatCost(): void {
  rule('4 · THE PRICE OF LYING LOW');
  const ticks = 100 * HEAT_DECAY_TICKS_PER_POINT;
  const cycles = ticks / FinanceEngine.BILLING_PERIOD_TICKS;
  console.log(
    `Shedding 100 heat takes ${ticks} ticks — ${cycles.toFixed(1)} billing cycles.\n`,
  );
  console.log(pad('board', 10) + 'cost of cooling from 100 to 0');
  for (const [name, hw] of BOARDS) {
    console.log(pad(name, 10) + c(FinanceEngine.upkeepFor(hw) * cycles));
  }
  console.log(
    `\nThis is the pressure #266 wanted: time is no longer free. Whether it is ` +
      `ENOUGH depends entirely on section 2.`,
  );
}

// ── 5. Borrowing, and the liquidation route ─────────────────────────────────

function reportCredit(): void {
  rule('5 · CREDIT AND THE LIQUIDATION ROUTE');
  console.log(pad('standing', 10) + pad('limit', 12) + pad('rate', 8) + 'interest per cycle at the limit');
  for (const standing of [4, 20, 50, 100]) {
    const limit = FinanceEngine.creditLimit(standing);
    console.log(
      pad(String(standing), 10) + pad(c(limit), 12) +
        pad(pct(FinanceEngine.rateFor(limit)), 8) + c(FinanceEngine.interestFor(limit)),
    );
  }

  console.log('\nDeliberate default, as a way to turn hardware into cash:');
  console.log(pad('board', 10) + pad('parts to take', 15) + 'cash recovered at the used rate');
  for (const [name, hw] of BOARDS) {
    if (name === 'stock') continue;
    let board = { ...hw };
    let parts = 0;
    let recovered = 0;
    // Value each level by what it costs to buy back (the shop curve), which is
    // what the store does — approximated here with the same doubling curve.
    while (true) {
      const axis = FinanceEngine.nextRepossessionAxis(board, STOCK);
      if (axis === null) break;
      board = FinanceEngine.downgraded(board, axis, STOCK);
      recovered += FinanceEngine.settlementFor(rebuyCost(board, axis));
      parts++;
      if (parts > 200) break;
    }
    console.log(pad(name, 10) + pad(String(parts), 15) + c(recovered));
  }
  console.log(
    `\nAt a ${pct(1 - FinanceEngine.RESALE_FRACTION)} haircut this should read as a bad ` +
      `trade taken deliberately, never as an income strategy.`,
  );
}

/** playerStore's curve: base × 2^(level−1), asked after the downgrade. */
const BASE_COST: Record<keyof PlayerHardware, number> = {
  cpuSlots: 1800, cpuLevel: 4200, ramGb: 2400, modemSpeed: 1400, encryption: 5000,
  scanner: 1600, sensor: 2200, gpu: 4500, soundcard: 1200, motion: 1500,
};
function rebuyCost(hw: PlayerHardware, axis: keyof PlayerHardware): number {
  const level =
    axis === 'ramGb' ? Math.log2(Math.max(1, hw.ramGb))
    : axis === 'sensor' || axis === 'gpu' || axis === 'soundcard' || axis === 'motion'
      ? hw[axis] + 1
      : hw[axis];
  return Math.round(BASE_COST[axis] * Math.pow(2, level - 1));
}

// ── 6. The hardware curve against its own running cost ──────────────────────

function reportCurve(): void {
  rule('6 · PURCHASE PRICE AGAINST RUNNING COST');
  console.log(
    'How many cycles of upkeep a part costs to run, relative to buying it —\n' +
      'the number that decides whether owning something is a commitment.\n',
  );
  console.log(pad('axis', 14) + pad('buy (stock→+1)', 17) + pad('+upkeep/cycle', 16) + 'cycles to equal the purchase');
  const CAPS: Record<keyof PlayerHardware, number> = {
    cpuSlots: 12, cpuLevel: 8, ramGb: 256, modemSpeed: 8, encryption: 8,
    scanner: 5, sensor: 4, gpu: 6, soundcard: 4, motion: 3,
  };
  for (const axis of HARDWARE_AXES) {
    const delta = FinanceEngine.upkeepDeltaFor(STOCK, axis, CAPS);
    const up = FinanceEngine.upgraded(STOCK, axis, CAPS);
    const buy = rebuyCost(up, axis);
    const cycles = delta > 0 ? buy / delta : Infinity;
    console.log(
      pad(axis, 14) + pad(c(buy), 17) + pad(c(delta), 16) +
        (Number.isFinite(cycles) ? cycles.toFixed(0) : '—'),
    );
    // Reported, not condemned. A part costing far more to buy than to run is
    // ordinary — a car is the same — and after #306 deliberately chose modest
    // pressure, a long payback is the intended shape rather than a fault. It
    // stays in the report because it says WHICH axes the shop's second price
    // can move a decision on, which is worth knowing when tuning.
    if (Number.isFinite(cycles) && cycles > 200) {
      flag(
        'low',
        'LONG-PAYBACK',
        `${axis} takes ${cycles.toFixed(0)} cycles of upkeep to equal its purchase ` +
          `price, so its running cost is unlikely to sway a purchase. Expected for an ` +
          `axis bought in doublings; worth noticing if it spreads to the rest.`,
      );
    }
  }
}

// ── 7. What it would take to make the bill matter ───────────────────────────

/**
 * The ratio in section 2 is rate-per-tick against income-per-tick, so
 * SHORTENING THE CYCLE CANNOT FIX IT — halve the period and you halve the bill
 * with it. That matters because the PRD's own tuning guidance says to reach for
 * the period before the rate; for this particular defect that guidance is
 * wrong, and the sweep is here to show it rather than assert it.
 */
function reportSweep(): void {
  rule('7 · WHAT WOULD MAKE THE BILL MATTER');
  const period = FinanceEngine.BILLING_PERIOD_TICKS;

  console.log('First: the period lever, held against the same income.\n');
  console.log(pad('period', 12) + pad('upkeep/cycle', 15) + pad('income/cycle', 15) + 'share');
  const perTickIncome = missionPayout(3) / JOB_TICKS.unhurried;
  for (const p of [1000, 2000, 4000, 8000]) {
    const scale = p / period;
    const up = FinanceEngine.upkeepFor(MID) * scale;
    const income = perTickIncome * p;
    console.log(
      pad(String(p) + 't', 12) + pad(c(up), 15) + pad(c(income), 15) + pct(up / income),
    );
  }
  console.log(
    '\nThe share does not move. Only the RATE changes it.\n',
  );

  console.log('Second: the rate multiplier needed for a given bite.\n');
  console.log(pad('×rate', 8) + pad('stock', 12) + pad('mid', 12) + pad('maxed', 12) + 'share (mid, unhurried)');
  for (const mult of [1, 5, 10, 20, 40]) {
    const shares = BOARDS.map(([, hw]) => FinanceEngine.upkeepFor(hw) * mult);
    const income = perTickIncome * period;
    console.log(
      pad('×' + mult, 8) +
        shares.map((s) => pad(c(s), 12)).join('') +
        pct(shares[1]! / income),
    );
  }
  console.log(
    `\nA bill worth noticing is usually 10–25% of income. Note the ceiling: at ×20 a\n` +
      `maxed board wants ${c(FinanceEngine.upkeepFor(MAXED) * 20)}, so MAX_UPKEEP (${c(FinanceEngine.MAX_UPKEEP)}) would clamp it and\n` +
      `flatten the top of the curve — the ceiling has to move with the rate.`,
  );
}

// ── Report ──────────────────────────────────────────────────────────────────

console.log('PHANTOM NODE — FINANCE BALANCE AUDIT');
console.log(
  `constants: period ${FinanceEngine.BILLING_PERIOD_TICKS}t · base ${c(FinanceEngine.BASE_UPKEEP)} · ` +
    `ceiling ${c(FinanceEngine.MAX_UPKEEP)} · grace ${FinanceEngine.GRACE_CYCLES} · ` +
    `used-rate ${pct(FinanceEngine.RESALE_FRACTION)} · prepay cap ${FinanceEngine.MAX_PREPAID_CYCLES}`,
);

reportBills();
reportPressure();
reportRunway();
reportHeatCost();
reportCredit();
reportCurve();
if (process.argv[2] === 'sweep') reportSweep();

rule('FINDINGS');
const order = { high: 0, medium: 1, low: 2 } as const;
findings.sort((a, b) => order[a.severity] - order[b.severity]);
const seen = new Set<string>();
for (const f of findings) {
  const key = f.code + f.detail.slice(0, 40);
  if (seen.has(key)) continue;
  seen.add(key);
  console.log(`[${f.severity.toUpperCase()}] ${f.code}\n    ${f.detail}\n`);
}
console.log(
  `${findings.filter((f) => f.severity === 'high').length} high · ` +
    `${findings.filter((f) => f.severity === 'medium').length} medium · ` +
    `${findings.filter((f) => f.severity === 'low').length} low`,
);
console.log(
  '\nWhat this cannot tell you: whether the pressure is FUN. That is why #306 is HITL.',
);
