import type { ServerFile } from '../types/filesystem';
import type { WorldServer, ServerType } from '../types/network';
import type {
  RecordKind,
  CivilRecord,
  CriminalRecord,
  AcademicRecord,
  FinancialRecord,
} from '../types/identity';
import { PLACEHOLDER_RE } from '../types/fileContent';
import type { FileContentPool } from '../types/fileContent';
import { FILE_CONTENT_POOL } from '../data/fileContentPool.generated';
import { mulberry32, hashString } from './rng';
import { TRACKS } from '../data/tracks';
import { CHEATS } from '../data/cheats';
import { getUndiscoveredHooks } from './CheatEngine';
import { getPopulation } from './IdentityEngine';
import { CardEngine } from './CardEngine';

type Rng = () => number;

// ── small procgen helpers ──────────────────────────────────────────────────

const FIRST_NAMES = [
  'Adisa', 'Briar', 'Caro', 'Demir', 'Elin', 'Fox', 'Gwen', 'Hadi',
  'Ines', 'Jana', 'Kai', 'Linh', 'Mara', 'Nori', 'Oren', 'Pia',
];
const LAST_NAMES = [
  'Vance', 'Helix', 'Korr', 'Lindgren', 'Okoro', 'Stein', 'Petrov',
  'Aalto', 'Chen', 'Dimas', 'Bellamy', 'Mwangi', 'Saito', 'Bonpartu',
];

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}
function fakeName(rng: Rng) {
  return `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`;
}
function fakeAmount(rng: Rng) {
  return (rng() * 480000 + 12000) | 0;
}
function fakeIBAN(rng: Rng) {
  const base = Math.floor(rng() * 1e16).toString().padStart(16, '0');
  return `CH${10 + Math.floor(rng() * 89)} ${base.slice(0, 4)} ${base.slice(4, 8)} ${base.slice(8, 12)} ${base.slice(12, 16)}`;
}
function num(rng: Rng, lo: number, hi: number) {
  return (rng() * (hi - lo) + lo) | 0;
}
function rule(len = 58) {
  return '─'.repeat(len);
}

/**
 * Replace the placeholder tokens in a pool body with seeded procedural values.
 * `{{SUBJECT}}` maps to the file's own subject-of-record (so a body can name the
 * record it's about); `{{NAME}}` / `{{IBAN}}` / `{{AMOUNT}}` draw fresh decoy
 * values per occurrence from the seeded rng. Unknown tokens are left intact —
 * the Slice-2 generator's validator guarantees the pool never contains any, so
 * a leftover here is a bug upstream, not a crash here.
 */
export function substitutePlaceholders(
  body: string,
  ctx: { subject: string; rng: Rng },
): string {
  return body.replace(PLACEHOLDER_RE, (whole, token: string) => {
    switch (token) {
      case 'SUBJECT':
        return ctx.subject;
      case 'NAME':
        return fakeName(ctx.rng);
      case 'IBAN':
        return fakeIBAN(ctx.rng);
      case 'AMOUNT':
        return `¢${fakeAmount(ctx.rng).toLocaleString()}`;
      default:
        return whole;
    }
  });
}

// ── per-type file templates ─────────────────────────────────────────────────
// Each template knows how to name itself and generate a plausible document
// body. A server draws a deterministic subset of its type's templates.

interface FileTemplate {
  base: string;
  exts: string[];
  gen: (rng: Rng, server: WorldServer, name: string) => string;
}

function header(name: string, subtitle: string) {
  return `${name}\n${rule()}\n${subtitle}\n`;
}

const TEMPLATES: Record<ServerType, FileTemplate[]> = {
  bank: [
    {
      base: 'account_balance',
      exts: ['db', 'csv'],
      gen: (rng, s, name) =>
        header(name, `institution: ${s.owner}`) +
        '\nACCOUNT BALANCES\n' +
        Array.from({ length: 6 }, () =>
          `  ${fakeIBAN(rng)}   ¢${fakeAmount(rng).toLocaleString().padStart(10)}   ${fakeName(rng)}`,
        ).join('\n'),
    },
    {
      base: 'wire_transfers',
      exts: ['log', 'csv'],
      gen: (rng, s, name) =>
        header(name, `# outbound settlements — ${s.owner}`) +
        Array.from({ length: 7 }, () =>
          `  ${num(rng, 8, 23)}:${num(rng, 10, 59)}  ¢${fakeAmount(rng).toLocaleString().padStart(9)} → ${fakeIBAN(rng).slice(-12)}`,
        ).join('\n'),
    },
    {
      base: 'audit_q3',
      exts: ['enc', 'pdf'],
      gen: (rng, _s, name) =>
        header(name, 'INTERNAL AUDIT — PRIVILEGED') +
        `\n  three settlements to shell accounts flagged.\n  responsible officer: ${fakeName(rng)}.\n  recommendation: bury before the regulator's Q4 sweep.\n  do NOT copy off-network. (you are reading this off-network.)`,
    },
    {
      base: 'beneficiary',
      exts: ['db', 'enc'],
      gen: (rng, _s, name) =>
        header(name, 'beneficial ownership register') +
        '\n' +
        Array.from({ length: 5 }, () =>
          `  ${fakeName(rng).padEnd(22)} ${num(rng, 12, 88)}%   via ${pick(rng, ['Cayman', 'Zug', 'Panama', 'Delaware'])} SPV`,
        ).join('\n'),
    },
  ],
  government: [
    {
      base: 'classified_index',
      exts: ['enc', 'db'],
      gen: (rng, _s, name) =>
        header(name, 'CLASSIFIED — DO NOT REDISTRIBUTE') +
        `\nsubject: ${fakeName(rng)}\nclearance: ${pick(rng, ['CONFIDENTIAL', 'SECRET', 'TOP-SECRET'])}\ncase: ${pick(rng, ['DOMESTIC-INT', 'CYBER-FOREIGN', 'INSIDER-THREAT'])}-${num(rng, 1000, 99999)}\n\nsummary:\n  subject of interest linked to a known darknet broker\n  network. surveillance approved by judge ${fakeName(rng)}.`,
    },
    {
      base: 'surveillance_q3',
      exts: ['pcap', 'enc'],
      gen: (rng, _s, name) =>
        header(name, '# intercept manifest') +
        '\n' +
        Array.from({ length: 6 }, () =>
          `  ${num(rng, 0, 254)}.${num(rng, 0, 254)}.${num(rng, 0, 254)}.${num(rng, 0, 254)}  ${pick(rng, ['VOIP', 'IMSI', 'DNS', 'TLS-SNI'])}  flagged`,
        ).join('\n'),
    },
    {
      base: 'personnel',
      exts: ['db', 'pgp'],
      gen: (rng, s, name) =>
        header(name, `staff roster — ${s.owner}`) +
        '\n' +
        Array.from({ length: 6 }, () =>
          `  ${fakeName(rng).padEnd(22)} clearance-${num(rng, 1, 5)}   badge ${num(rng, 10000, 99999)}`,
        ).join('\n'),
    },
  ],
  academic: [
    {
      base: 'student_records',
      exts: ['db', 'xls'],
      gen: (rng, s, name) =>
        header(name, `registrar — ${s.owner}`) +
        '\nID          NAME                     PROG    GPA\n' +
        Array.from({ length: 7 }, () =>
          `${num(rng, 1e7, 9e7)}   ${fakeName(rng).padEnd(23)}${pick(rng, ['CS', 'EE', 'BIO', 'MATH'])}     ${(rng() * 2 + 2).toFixed(2)}`,
        ).join('\n'),
    },
    {
      base: 'thesis_draft',
      exts: ['pdf', 'tex'],
      gen: (rng, _s, name) =>
        header(name, `"On Covert Channels in ${pick(rng, ['Mesh', 'Quantum', 'Optical'])} Networks"`) +
        `\n  abstract: we demonstrate exfiltration at ${num(rng, 2, 40)} kbit/s\n  through timing side-channels. supervisor: Prof. ${fakeName(rng)}.\n  [ch. 4 redacted at the request of an unnamed sponsor]`,
    },
    {
      base: 'grades_2026',
      exts: ['xls', 'csv'],
      gen: (rng, _s, name) =>
        header(name, 'grade override log') +
        '\n' +
        Array.from({ length: 5 }, () =>
          `  ${fakeName(rng).padEnd(22)} ${pick(rng, ['F→A', 'D→B', 'C→A'])}   auth: ${pick(rng, ['dean', 'bursar', '(none)'])}`,
        ).join('\n'),
    },
    {
      base: 'disciplinary',
      exts: ['enc', 'pdf'],
      gen: (rng, _s, name) =>
        header(name, 'CONFIDENTIAL — office of student conduct') +
        `\n  ${fakeName(rng)} — unauthorized lab access, 03:14.\n  claimed to be "just looking at the mainframe".`,
    },
  ],
  corporate: [
    {
      base: 'employee_records',
      exts: ['db', 'xls'],
      gen: (rng, s, name) =>
        header(name, `HR export — ${s.owner}`) +
        '\n' +
        Array.from({ length: 6 }, () =>
          `  ${fakeName(rng).padEnd(22)} ¢${fakeAmount(rng).toLocaleString().padStart(8)}/yr   ${pick(rng, ['eng', 'sales', 'legal', 'exec'])}`,
        ).join('\n'),
    },
    {
      base: 'executive_contracts',
      exts: ['enc', 'pdf'],
      gen: (rng, s, name) =>
        header(name, `INTERNAL MEMO — ${s.owner}`) +
        `\nfrom: ${fakeName(rng)} (board)\nto:   ${fakeName(rng)} (legal)\n\n  the merger committee flagged three irregular\n  transactions. we will not depose voluntarily.\n  move the q4 forecast to off-cycle reporting.`,
    },
    {
      base: 'rd_phase4',
      exts: ['enc', 'bin'],
      gen: (rng, _s, name) =>
        header(name, 'R&D — PHASE 4 [restricted]') +
        `\n  project ${pick(rng, ['CHIMERA', 'HALFLIGHT', 'OBSIDIAN', 'DAYBREAK'])}\n  status: ${num(rng, 40, 95)}% · burn ¢${fakeAmount(rng).toLocaleString()}/mo\n  note: do not let the ${pick(rng, ['auditors', 'press', 'union'])} see the toxicology annex.`,
    },
    {
      base: 'payroll_q3',
      exts: ['xls', 'csv'],
      gen: (rng, _s, name) =>
        header(name, 'payroll run — off-books tab') +
        '\n' +
        Array.from({ length: 5 }, () =>
          `  consultant #${num(rng, 100, 999)}   ¢${fakeAmount(rng).toLocaleString().padStart(9)}  cash`,
        ).join('\n'),
    },
  ],
  isp: [
    {
      base: 'routing_table',
      exts: ['cfg', 'log'],
      gen: (rng, s, name) =>
        header(name, `# routing snapshot — ${s.ip}`) +
        Array.from({ length: 8 }, () =>
          `  peer ${num(rng, 0, 254)}.${num(rng, 0, 254)}.${num(rng, 0, 254)}.${num(rng, 0, 254)}`.padEnd(28) +
          `AS${num(rng, 100, 60000).toString().padStart(5, '0')}  hops=${num(rng, 1, 12)}`,
        ).join('\n'),
    },
    {
      base: 'session_log',
      exts: ['log', 'pcap'],
      gen: (rng, _s, name) =>
        header(name, '# subscriber sessions') +
        '\n' +
        Array.from({ length: 6 }, () =>
          `  ${num(rng, 0, 254)}.${num(rng, 0, 254)}.${num(rng, 0, 254)}.${num(rng, 0, 254)}  up ${num(rng, 1, 900)}m  ${num(rng, 1, 9000)}MB`,
        ).join('\n'),
    },
    {
      base: 'peer_handshake',
      exts: ['cfg', 'log'],
      gen: (rng, _s, name) =>
        header(name, 'BGP peering agreement') +
        `\n  transit to AS${num(rng, 100, 60000)} — settlement-free\n  contact NOC: noc@${pick(rng, ['nexlink', 'corewave', 'blackfiber'])}.net`,
    },
  ],
  darknet: [
    {
      base: 'drop_manifest',
      exts: ['onion', 'enc'],
      gen: (rng, _s, name) =>
        header(name, '[encrypted manifest]') +
        `\n  drop_id: ${num(rng, 1e6, 9e8)}\n  broker: ${pick(rng, ['SHARD', 'TZAR', 'ECHO_3', 'OBLIVIA'])}\n  payload: ${pick(rng, ['proxy-bypass-v4-warez', 'firstvault-keys', 'ghost-protocol-spec'])}\n  signed: GHOST_7`,
    },
    {
      base: 'broker_ledger',
      exts: ['enc', 'bin'],
      gen: (rng, _s, name) =>
        header(name, 'ledger — off-chain settlements') +
        '\n' +
        Array.from({ length: 5 }, () =>
          `  ${pick(rng, ['xmr', 'btc', 'eth'])}  ${(rng() * 40).toFixed(3)}  → ${fakeIBAN(rng).slice(-10).replace(/ /g, '')}`,
        ).join('\n'),
    },
    {
      base: 'ghost_routes',
      exts: ['onion', 'bin'],
      gen: (rng, _s, name) =>
        header(name, 'bounce mesh — do not share') +
        '\n' +
        Array.from({ length: 5 }, () => `  → ${pick(rng, ['gw', 'isp', 'relay'])}-${num(rng, 1, 99)}`).join('\n'),
    },
    {
      base: 'safe_keys',
      exts: ['enc', 'onion'],
      gen: (rng, _s, name) =>
        header(name, 'key material [BURN AFTER READ]') +
        `\n  master: ${Array.from({ length: 4 }, () => num(rng, 4096, 65535).toString(16)).join('-')}`,
    },
  ],
  // Expansion surfaces — reuse the closest analogue's templates.
  cloud: [],
  iot: [],
  exchange: [],
  mesh: [],
  gateway: [],
};

// Fallbacks for the 2026 expansion server types.
TEMPLATES.cloud = TEMPLATES.corporate;
TEMPLATES.exchange = TEMPLATES.bank;
TEMPLATES.iot = TEMPLATES.isp;
TEMPLATES.mesh = TEMPLATES.isp;

// ── easter eggs ─────────────────────────────────────────────────────────────
// A deliberately diverse pool — film, games, in-game lore and hacker culture —
// so most players stumble onto at least one reference they recognise. A server
// has at most one, chosen deterministically from its seed.

// ── hints toward the previous owner's debug hooks ───────────────────────────
//
// Rare and deliberately oblique. A hint gestures at a code and NEVER contains
// one — the remembering is the puzzle, and handing over the answer would delete
// the feature it belongs to. Enforced by a test over the whole catalog.
//
// These are not the previous owner's notes. He wrote hooks into his own box;
// these are other people's — a sysadmin's scratch file, a saved forum post,
// somebody's 4am chat log left on a corporate share. The culture is what is
// shared, which is why a nudge about a 1993 shooter turns up on a logistics
// file server.
//
// They ride the easter-egg flag, so they inherit its exclusion from contract
// objectives for free: `targetFileFor` filters on `!isEasterEgg && subject`,
// and these have neither. That exclusion is load-bearing — a hint file must
// never be deliverable as the wrong payload — so it is asserted directly
// rather than assumed, the same way the music drops are.
const HINT_CHANCE = 0.07;

const HINT_WRAPPERS: { name: string; sizeKb: number; frame: (h: string) => string }[] = [
  {
    name: '_scratch_4am.txt',
    sizeKb: 1,
    frame: (h) => `notes to self, do not file\n${rule()}\n\n${h}\n\ni will remember it. i always say that.`,
  },
  {
    name: 're_old_machines.eml',
    sizeKb: 2,
    frame: (h) =>
      `> you asked what i meant about the doors\n${rule()}\n\n${h}\n\nthat is all you get. work for it like the rest of us did.`,
  },
  {
    name: 'forum_thread_saved.txt',
    sizeKb: 2,
    frame: (h) =>
      `[thread archived — 41 replies]\n${rule()}\n\nOP: does anyone else remember the old words?\n\nreply #12:\n  ${h}\n\nreply #13:\n  do not just post it. half the point is the remembering.`,
  },
  {
    name: 'handover_notes.md',
    sizeKb: 1,
    frame: (h) =>
      `# handover — read before you touch anything\n${rule()}\n\nthe box has doors in it. the last person who ran it was sentimental about naming them.\n\n${h}\n\nthat is the only one i worked out. good luck with the rest.`,
  },
];

/**
 * Roll a hint file, biased toward hooks the player has not found yet.
 *
 * The undiscovered set arrives through a module snapshot rather than a store
 * import — see `CheatEngine.setUndiscoveredHooks` for why the file system must
 * not reach into `cheatStore`.
 */
function hintFileFor(rng: () => number): ServerFile | undefined {
  if (rng() >= HINT_CHANCE) return undefined;

  const withHints = CHEATS.filter((c) => c.hints.length > 0);
  if (withHints.length === 0) return undefined;
  const undiscovered = new Set(getUndiscoveredHooks(withHints.map((c) => c.id)));
  const pool = withHints.filter((c) => undiscovered.has(c.id));
  const source = (pool.length > 0 ? pool : withHints)[
    Math.floor(rng() * (pool.length > 0 ? pool.length : withHints.length))
  ]!;

  const hint = source.hints[Math.floor(rng() * source.hints.length)]!;
  const wrapper = HINT_WRAPPERS[Math.floor(rng() * HINT_WRAPPERS.length)]!;

  return {
    name: wrapper.name,
    sizeKb: wrapper.sizeKb,
    kind: 'file',
    isEasterEgg: true,
    // The same joke value every other egg carries. Reading one is free — `cat`
    // always is — and a broker who pays 1337 for somebody's nostalgia is in
    // keeping with a broker who pays it for a Zork quote.
    saleValue: 1337,
    contents: wrapper.frame(hint),
  };
}

const EASTER_EGGS: ServerFile[] = [
  {
    name: 'readme_fsociety.txt', sizeKb: 3, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'hello, friend.\n' + rule() +
      '\nhello, friend? that\'s lame. maybe i should give you a name.\n' +
      'but that\'s a slippery slope. you\'re only in my head. we have\n' +
      'to remember that.\n\n  — leave me here. delete yourself. we are fsociety.',
  },
  {
    name: 'zero_cool.nfo', sizeKb: 2, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'ZERO COOL // CRASH OVERRIDE\n' + rule() +
      '\n  "HACK THE PLANET!"\n\n  they\'re trapping a rat. a virus. da vinci.\n  Acid Burn was here. mess with the best, die like the rest.\n  RISC architecture is gonna change everything.',
  },
  {
    name: 'follow_the_white_rabbit.txt', sizeKb: 1, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'Wake up, Neo...\n' + rule() +
      '\nThe Matrix has you.\nFollow the white rabbit.\n\nknock, knock.',
  },
  {
    name: 'wopr_backdoor.log', sizeKb: 4, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'LOGON: JOSHUA\n' + rule() +
      '\nGREETINGS PROFESSOR FALKEN.\n\nSHALL WE PLAY A GAME?\n\n  > GLOBAL THERMONUCLEAR WAR\n\nA STRANGE GAME.\nTHE ONLY WINNING MOVE IS NOT TO PLAY.\n\nHOW ABOUT A NICE GAME OF CHESS?',
  },
  {
    name: 'ctOS_masterkey.cfg', sizeKb: 5, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      '# ctOS — city operating system\n' + rule() +
      '\ntraffic_lights = OVERRIDE\nbridges       = OVERRIDE\ncamera_grid   = OWNED\n\n# everyone is connected. everyone is vulnerable.\n# — DedSec',
  },
  {
    name: 'revelation.vir', sizeKb: 8, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'REVELATION v?.?  [Introversion]\n' + rule() +
      '\n  target: every networked machine on earth.\n  author: ARC.\n  counter-agent: Faith (Arunmor).\n\n  "The revolution will be digitised."\n  do NOT execute on a live gateway. (again.)',
  },
  {
    name: 'still_alive.txt', sizeKb: 2, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      ' APERTURE SCIENCE\n' + rule() +
      '\nThis was a triumph. I\'m making a note here: HUGE SUCCESS.\n\nThe cake is a lie.\nThe cake is a lie.\nThe cake is a lie.\n\n(still alive)',
  },
  {
    name: 'HAL9000.log', sizeKb: 3, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'HAL 9000 // heuristic algorithmic\n' + rule() +
      '\n> open the pod bay doors, HAL.\n\nI\'m sorry, Dave. I\'m afraid I can\'t do that.\n\nThis mission is too important for me to allow you to jeopardize it.\nI know that you and Frank were planning to disconnect me.',
  },
  {
    name: 'answer.txt', sizeKb: 1, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'THE ANSWER TO LIFE, THE UNIVERSE, AND EVERYTHING\n' + rule() +
      '\n  42\n\n(the tricky part was always the question.)\n— Deep Thought, after 7.5 million years',
  },
  {
    name: 'grue.txt', sizeKb: 1, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      '> LOOK\n' + rule() +
      '\nIt is pitch black. You are likely to be eaten by a grue.\n\n> GO NORTH\nYou have been eaten by a grue.\n\n*** You have died ***',
  },
  {
    name: 'flynn.txt', sizeKb: 1, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'ENCOM — grid access\n' + rule() +
      '\nGreetings, programs!\n\n  "The Grid. A digital frontier..."\n  end of line.',
  },
  {
    name: 'teapot.http', sizeKb: 1, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'GET /coffee HTTP/1.1\n' + rule() +
      '\nHTTP/1.1 418 I\'m a teapot\nContent-Type: text/plain\n\nThe requested entity body is short and stout.\nI cannot brew coffee. I am, permanently, a teapot.',
  },
  {
    name: 'correct_horse.txt', sizeKb: 1, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'password entropy // xkcd 936\n' + rule() +
      '\n  Tr0ub4dor&3   → ~28 bits, hard for humans, easy for machines\n  correcthorsebatterystaple → ~44 bits\n\nThrough 20 years of effort, we\'ve successfully trained\neveryone to use passwords that are hard for humans to\nremember, but easy for computers to guess.',
  },
  {
    name: 'passwords_LEAKED.txt', sizeKb: 2, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'top credentials (do not laugh)\n' + rule() +
      '\n  1. 123456\n  2. password\n  3. admin\n  4. letmein\n  5. hunter2   <- shows up as ******* on your screen, right?\n  6. qwerty\n  7. iloveyou',
  },
  {
    name: 'kilroy.txt', sizeKb: 1, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      '        ___\n   .---\'   \'---.\n  |  o     o  |\n  |     ^     |     KILROY WAS HERE\n   \\  \\___/  /\n    `-------\'\n\nsomeone was on this box before you. someone is always before you.',
  },
  {
    name: 'GHOST_7.manifesto', sizeKb: 6, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'GHOST_7 // do not trace what cannot be caught\n' + rule() +
      '\n  you keep bouncing through the same three relays.\n  i built a histogram. i know your route before you draw it.\n\n  the gateway you stole was mine first. every door you open,\n  i opened it years ago and left it open for you.\n\n  keep going. i want to see how close you get.',
  },
  {
    name: '_prev_owner.readme', sizeKb: 4, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'if you\'re reading this, they got me.\n' + rule() +
      '\n  this gateway has a backdoor i never found the source of.\n  it phones home. i don\'t know to whom. i named it PHANTOM.\n\n  sell the hardware. burn the identity. do NOT keep hacking gov-fsb.\n  i did. that\'s why you\'re reading a dead man\'s readme.',
  },
  {
    name: 'x-server_bit.log', sizeKb: 2, kind: 'file', isEasterEgg: true, saleValue: 1337,
    contents:
      'entropy // x-server\n' + rule() +
      '\n  > whoami\n  Bit.\n\n  the corp that killed me is called Entropy. they run the\n  labyrinth. if you\'re in here, you\'re already deeper than i got.\n  finish it.',
  },
];

// ── music releases ──────────────────────────────────────────────────────────
// Rare `.mod` files sitting among the documents. They are the only reward in
// the game that isn't money: no sale value, no Vault entry, never a contract
// objective. Note the deliberate absence of `subject` — that is what keeps a
// release out of `targetFileFor`, so a track can never be mistaken for the
// record a contract is asking for.

/** Roughly this share of hosts carry a release. */
const TRACK_DROP_RATE = 0.12;

/** Scene culture lives on these hosts, so releases turn up there more often. */
const TRACK_DROP_BIAS: Partial<Record<ServerType, number>> = {
  darknet: 2.2,
  academic: 1.6,
};

/** Releases the world hands out. Mailed and factory tracks are excluded. */
const DROP_POOL = TRACKS.filter((t) => t.origin === 'drop');

/** `title-group.mod`, the way a scene release is named. */
function releaseFileName(title: string, group: string): string {
  const slug = (v: string) =>
    v.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return `${slug(title)}-${slug(group)}.mod`;
}

/**
 * Which release this host carries, if any.
 *
 * Deterministic per server, and the choice spreads across the pool by id
 * rather than by the rng — otherwise a run could roll the same release onto
 * every host that has one, and the collection would stall.
 */
function trackFileFor(server: WorldServer, rng: Rng): ServerFile | null {
  if (DROP_POOL.length === 0) return null;
  const chance = TRACK_DROP_RATE * (TRACK_DROP_BIAS[server.type] ?? 1);
  if (rng() >= chance) return null;
  const track = DROP_POOL[hashString(`mod:${server.id}`) % DROP_POOL.length]!;
  return {
    name: releaseFileName(track.title, track.group),
    sizeKb: num(rng, 90, 420),
    kind: 'file',
    contents: track.nfo,
    // Never sellable. A collectible that shows up on the broker desk stops
    // being a collectible and becomes another income line.
    saleValue: 0,
    isTrack: true,
    trackId: track.id,
  };
}

// ── leaked full-disk dumps ────────────────────────────────────────────────────
// The fuller alternative to a scanner reconstruction: a real backup of a peer
// host, found on this one. Rare, and biased toward the hosts that plausibly
// hold other machines' backups.

/**
 * Code cards are rarer than dumps and biased toward the places staff credentials
 * plausibly sit — an office fileshare, not a router.
 */
const CARD_DROP_RATE = 0.07;
const CARD_DROP_BIAS: Partial<Record<ServerType, number>> = {
  corporate: 1.8,
  government: 1.6,
  bank: 1.5,
  academic: 1.2,
};

const DUMP_DROP_RATE = 0.1;
const DUMP_DROP_BIAS: Partial<Record<ServerType, number>> = {
  corporate: 1.6, // DR backups of the fleet
  cloud: 2, // buckets full of everyone's snapshots
  government: 1.4,
  darknet: 1.8, // somebody else already breached it and dumped it
};

/**
 * A staff member's authentication CODE CARD, if this host has one lying around.
 *
 * A key you CARRY rather than a secret you learn: the card belongs to one named
 * person, and a host that authenticates by card challenges a different cell each
 * time. Coverage is decided by HOW it turned up — a scan of the physical card is
 * complete, a photograph or a half-corrupt archive is partial — which is what
 * makes an incomplete steal playable rather than worthless.
 *
 * Deterministic per (server, seed). Carries no `subject`, so like a track and a
 * dump it can never be a contract's wanted file.
 */
function codeCardFileFor(server: WorldServer, rng: Rng): ServerFile | null {
  const chance = CARD_DROP_RATE * (CARD_DROP_BIAS[server.type] ?? 1);
  if (rng() >= chance) return null;
  const pop = getPopulation();
  if (pop.identities.length === 0) return null;
  const person = pop.identities[num(rng, 0, pop.identities.length)]!;

  // How it survived decides how much of it you get.
  const forms = [
    { name: 'codecard-scan.pdf', coverage: 1, note: 'a clean flatbed scan of the whole card' },
    { name: 'codecard-photo.jpg', coverage: 0.62, note: 'a phone photo, one corner out of frame' },
    { name: 'codecard-partial.bak', coverage: 0.4, note: 'a half-corrupt archive; most rows unreadable' },
  ] as const;
  const form = forms[num(rng, 0, forms.length)]!;

  return {
    name: `${person.name.toLowerCase().replace(/[^a-z]+/g, '-')}-${form.name}`,
    sizeKb: num(rng, 40, 900),
    kind: 'file',
    contents: [
      `# authentication code card — ${person.name}`,
      `# ${form.note}`,
      '#',
      '# The card is a grid. A host that uses card auth asks for one cell at a',
      '# time, so what matters is not knowing a password — it is holding this.',
      `[[ ${CardEngine.CARD_ROWS} x ${CardEngine.CARD_COLS} code grid · ${CardEngine.coveragePct(form.coverage)}% legible ]]`,
    ].join('\n'),
    saleValue: 0,
    isCodeCard: true,
    cardIdentityId: person.id,
    cardOwnerName: person.name,
    cardCoverage: form.coverage,
  };
}

/**
 * A leaked dump this host carries, if any. It images a *peer* — a host this one
 * is wired to (`connections`) — so it hands you recon on the next target rather
 * than the one you're already in. Falls back to imaging this host itself when
 * it has no peers. Deterministic per (server, seed).
 */
function dumpFileFor(server: WorldServer, rng: Rng): ServerFile | null {
  const chance = DUMP_DROP_RATE * (DUMP_DROP_BIAS[server.type] ?? 1);
  if (rng() >= chance) return null;
  const peers = server.connections ?? [];
  const dumpServerId =
    peers.length > 0 ? peers[hashString(`dump:${server.id}`) % peers.length]! : server.id;
  const stamp = `${num(rng, 2024, 2027)}${String(num(rng, 1, 12)).padStart(2, '0')}${String(num(rng, 1, 28)).padStart(2, '0')}`;
  return {
    name: `dr-backup-${dumpServerId}-${stamp}.img`,
    sizeKb: num(rng, 240000, 1800000),
    kind: 'file',
    contents: [
      `# full-disk image · ${dumpServerId} · captured ${stamp}`,
      '# disaster-recovery snapshot — should never have left the vault host.',
      '# a complete capture: no reconstruction gaps. apply it from the Vault.',
      `[[ ${num(rng, 4, 64)} GB raw image — not a document ]]`,
    ].join('\n'),
    saleValue: 0,
    isColdDump: true,
    dumpServerId,
  };
}

// ── engine ──────────────────────────────────────────────────────────────────

const cache = new Map<string, ServerFile[]>();

/**
 * The run's world seed, pushed by `networkStore`.
 *
 * Published as a snapshot rather than imported, for the same reason
 * `getUndiscoveredHooks` is: this module is reached *by* the stores, and
 * importing one back would close a cycle through `gameStore`. Same pattern
 * `settings.ts` uses.
 *
 * Zero is the pre-seed world — every save built the identical shelf on every
 * host, which is what made eleven of the nineteen easter eggs unreachable
 * content rather than rare content. Kept as the default so a caller that never
 * sets a seed behaves exactly as before.
 */
let worldSeed = 0;

export function setWorldSeed(seed: number): void {
  if (seed === worldSeed) return;
  worldSeed = seed;
  // A new seed means a different world. Anything already built is from the old
  // one, and handing that back would mix two runs' shelves together.
  cache.clear();
}

export function getWorldSeed(): number {
  return worldSeed;
}

// ── Identity records surfaced as readable files ──────────────────────────────
// A global-database host (Civil Registry / Criminal Database / Academic Registry)
// surfaces the whole population's records of its kind; a bank surfaces the
// financial records of its own account-holders. Records ride the ordinary file
// path so they read through the existing content view (the screen-graph
// deepening is #157's job). They carry no `subject`, so they can never be a
// steal_file contract's target file — M1 is unchanged.

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function renderCivilRecord(name: string, r: CivilRecord): string {
  return [
    'CIVIL REGISTRY RECORD',
    rule(),
    `name:       ${name}`,
    `citizen id: ${r.ssn}`,
    `d.o.b:      ${r.dob}`,
    `status:     ${r.status}`,
    `marital:    ${r.marital}`,
    r.deceased ? '\n*** RECORD FLAGGED: DECEASED ***' : '',
  ].filter(Boolean).join('\n');
}

function renderCriminalRecord(name: string, r: CriminalRecord): string {
  const body =
    r.convictions.length === 0
      ? '  none on file'
      : r.convictions
          .map((c) => `  · ${c.year}   ${c.charge}`)
          .join('\n');
  return ['CRIMINAL RECORD', rule(), `name: ${name}`, '', 'convictions:', body].join('\n');
}

function renderAcademicRecord(name: string, r: AcademicRecord): string {
  const quals =
    r.qualifications.length === 0
      ? '  (none)'
      : r.qualifications
          .map((q) => `  · ${q.year}  ${q.field} — ${q.grade}`)
          .join('\n');
  return [
    'ACADEMIC RECORD',
    rule(),
    `name:   ${name}`,
    `degree: ${r.degreeClass ?? 'none'}`,
    '',
    'qualifications:',
    quals,
  ].join('\n');
}

function renderFinancialRecord(
  server: WorldServer,
  name: string,
  r: FinancialRecord,
  nameOf: (id: string) => string,
): string {
  const recent = r.history
    .slice(-6)
    .map(
      (t) =>
        `  · #${String(t.tick).padStart(4, '0')}  ${t.direction === 'to' ? 'TO  ' : 'FROM'} ${nameOf(
          t.counterpartyId,
        ).padEnd(18)} ¢${t.amount.toLocaleString()}`,
    )
    .join('\n');
  return [
    `ACCOUNT RECORD — ${server.owner}`,
    rule(),
    `holder:  ${name}`,
    `balance: ¢${r.balance.toLocaleString()}`,
    `loan:    ¢${r.loan.toLocaleString()}`,
    '',
    'recent transfers:',
    recent || '  (none)',
  ].join('\n');
}

/**
 * An optional LLM-authored preamble that dresses a record, drawn from the Phase
 * 5.9 pool under the synthetic template base `record_<kind>`. The structured
 * fields are still engine-rendered below it; the pool only adds flavour prose,
 * and the subject-of-record stays engine-injected. Empty pool → no preamble, so
 * the game reads fine with or without a generated pool.
 */
function recordPreamble(
  serverType: ServerType,
  kind: RecordKind,
  subject: string,
  rng: Rng,
  pool: FileContentPool,
): string {
  const bodies = (pool[serverType] ?? []).filter(
    (b) => b.templateBase === `record_${kind}`,
  );
  if (bodies.length === 0) return '';
  return substitutePlaceholders(pick(rng, bodies).body, { subject, rng }) + `\n\n${rule()}\n`;
}

/**
 * The player's own rap sheet, pushed by playerStore. Published as a snapshot
 * (never imported) for the same acyclic reason as the world seed / population.
 * The Criminal Database surfaces it as a record you can find and scrub — the
 * diegetic face of heat. Empty = no player record shown.
 */
let playerRapSheet: { charge: string; tick: number }[] = [];

export function setPlayerRapSheet(convictions: { charge: string; tick: number }[]): void {
  playerRapSheet = convictions;
}

/** The player's own criminal record file, or null when the sheet is clean. */
function playerRecordFile(): ServerFile | null {
  if (playerRapSheet.length === 0) return null;
  const body = [
    'CRIMINAL RECORD',
    rule(),
    'name: [YOU — active investigation]',
    '',
    'convictions:',
    ...playerRapSheet.map((c) => `  · ${c.charge}`),
    '',
    'status: WANTED. this record is on you. scrub it before it hardens.',
  ].join('\n');
  return {
    name: 'your_record.rec',
    sizeKb: 2,
    kind: 'file',
    contents: body,
    saleValue: 0,
    // Marked as the player's record (no `subject`, so never a steal target).
    identityId: 'you',
    recordKind: 'criminal',
  };
}

/**
 * The record files a database / bank host surfaces. Deterministic: it reads the
 * live seeded population, so the same host shows the same records across a
 * session. Financial records are scoped to the account-holders of THIS bank.
 * The `pool` seam defaults to the generated content pool; tests inject their own.
 */
function recordFilesFor(
  server: WorldServer,
  kind: RecordKind,
  pool: FileContentPool = FILE_CONTENT_POOL,
): ServerFile[] {
  const pop = getPopulation();
  const nameOf = (id: string) => pop.byId.get(id)?.name ?? '[unknown]';
  const files: ServerFile[] = [];
  for (const person of pop.identities) {
    let body: string | null = null;
    if (kind === 'civil') {
      body = renderCivilRecord(person.name, pop.civil(person.id)!);
    } else if (kind === 'criminal') {
      body = renderCriminalRecord(person.name, pop.criminal(person.id)!);
    } else if (kind === 'academic') {
      body = renderAcademicRecord(person.name, pop.academic(person.id)!);
    } else if (kind === 'financial') {
      const fin = pop.financial(person.id)!;
      if (fin.bankServerId !== server.id) continue; // only this bank's holders
      body = renderFinancialRecord(server, person.name, fin, nameOf);
    }
    if (body === null) continue;
    // A per-record seeded rng keeps the pool pick + decoy substitution stable.
    const rng = mulberry32(hashString(`${person.id}:${kind}:rec`));
    const contents = recordPreamble(server.type, kind, person.name, rng, pool) + body;
    files.push({
      name: `${slug(person.name)}_${person.id.slice(-4)}.rec`,
      sizeKb: 2,
      kind: 'file',
      contents,
      saleValue: 200 + server.securityLevel * 120,
      identityId: person.id,
      recordKind: kind,
    });
  }
  // The Criminal Database also holds YOUR record once the world has convictions
  // on you — the diegetic face of heat, findable and scrub-able.
  if (kind === 'criminal') {
    const own = playerRecordFile();
    if (own) files.push(own);
  }
  return files;
}

function buildFiles(server: WorldServer): ServerFile[] {
  // A global-database host shows records, not templated loot / eggs.
  if (server.recordDb) return recordFilesFor(server, server.recordDb);
  // Mixing the run's seed in is what makes a host's shelf — and the easter egg
  // it may carry — differ between saves. Seeding on the server id alone meant
  // every playthrough dealt the same eight eggs on the same hosts, forever.
  const rng = mulberry32((hashString(server.id) ^ 0x5f3759df) + worldSeed);
  const templates = TEMPLATES[server.type] ?? TEMPLATES.corporate;

  // Deterministic shuffle, then take 3–5 templates.
  const pool = [...templates].sort(() => rng() - 0.5);
  const count = Math.min(pool.length, num(rng, 3, pool.length + 1) || 3);
  const files: ServerFile[] = [];

  for (let i = 0; i < count; i++) {
    const t = pool[i]!;
    const ext = pick(rng, t.exts);
    const name = `${t.base}_${num(rng, 1000, 9999)}.${ext}`;
    // The "subject of record" lives only in the contents footer — never the
    // filename — so a steal_file contract that names a subject forces the
    // player to `cat` files to find the match.
    const subject = fakeName(rng);
    // Prefer an LLM-authored pool body for this (type, template) when one has
    // been generated; otherwise fall back to the hand-written template. Either
    // way the subject-of-record footer is engine-appended, so the puzzle is
    // unchanged whether or not the pool is populated.
    const poolBodies = (FILE_CONTENT_POOL[server.type] ?? []).filter(
      (b) => b.templateBase === t.base,
    );
    const docBody =
      poolBodies.length > 0
        ? substitutePlaceholders(pick(rng, poolBodies).body, { subject, rng })
        : t.gen(rng, server, name);
    const contents = docBody + `\n\n${rule()}\nsubject of record: ${subject}`;
    files.push({
      name,
      sizeKb: num(rng, 40, 64000),
      kind: 'file',
      contents,
      saleValue: Math.round(300 + server.securityLevel * 280 + rng() * 220),
      subject,
    });
  }

  // ~45% of servers hide exactly one easter egg. Higher-security boxes are
  // slightly likelier to hold the good stuff.
  const eggChance = 0.4 + server.securityLevel * 0.03;
  if (rng() < eggChance) {
    const egg = EASTER_EGGS[Math.floor(rng() * EASTER_EGGS.length)]!;
    // Splice it somewhere in the middle so it doesn't always sort first.
    files.splice(num(rng, 1, files.length + 1), 0, { ...egg });
  }

  // A music release rolls independently of the egg — a host can hold both, and
  // finding two odd things on one box is a good evening.
  const release = trackFileFor(server, rng);
  if (release) files.splice(num(rng, 1, files.length + 1), 0, release);

  // Rarer still: somebody's personal notes, left on a machine that was never
  // theirs, gesturing at a door in the previous owner's gateway.
  const hint = hintFileFor(rng);
  if (hint) files.splice(num(rng, 1, files.length + 1), 0, hint);

  // Rolled LAST, on purpose: a leaked full-disk dump of a peer this host syncs
  // with — full recon on the next target, sitting on this one. It draws from
  // the rng only after every other placement, so adding it does not shift the
  // seeded streams the eggs / releases / hint notes depend on.
  const dump = dumpFileFor(server, rng);
  if (dump) files.splice(num(rng, 1, files.length + 1), 0, dump);

  // Rolled after the dump, for the same reason the dump is rolled after
  // everything else: a new rng consumer inserted mid-stream reshuffles every
  // downstream deal, and the egg / release / hint-note streams are pinned.
  const card = codeCardFileFor(server, rng);
  if (card) files.splice(num(rng, 1, files.length + 1), 0, card);

  // A bank also holds the financial records of its own account-holders, on top
  // of its templated loot. Appended last so the seeded streams above (eggs,
  // releases, dumps) are untouched; record files carry no `subject`, so they
  // stay out of the steal_file target pool.
  if (server.type === 'bank') files.push(...recordFilesFor(server, 'financial'));

  return files;
}

export const FileSystemEngine = {
  /** Deterministic file table for a server. Stable across the session. */
  filesFor(server: WorldServer): ServerFile[] {
    const hit = cache.get(server.id);
    if (hit) return hit;
    const built = buildFiles(server);
    cache.set(server.id, built);
    return built;
  },

  /**
   * Drop the built-file cache.
   *
   * The cache is why a host's shelf is stable within a session even though the
   * hint layer reads live state: whichever note a box was holding the first
   * time you looked, it keeps holding. Tests need to re-roll a world under a
   * different undiscovered set, and an identity reset should not inherit the
   * outgoing run's shelves.
   */
  clearCache(): void {
    cache.clear();
  },

  findFile(server: WorldServer, name: string): ServerFile | undefined {
    const lower = name.toLowerCase();
    return this.filesFor(server).find((f) => f.name.toLowerCase() === lower);
  },

  /** The record files a database/bank host surfaces. Exposed for tests that
   *  inject a custom content pool; production reads the generated pool. */
  recordFilesFor(
    server: WorldServer,
    kind: RecordKind,
    pool?: FileContentPool,
  ): ServerFile[] {
    return recordFilesFor(server, kind, pool);
  },

  /**
   * The specific file a steal_file contract wants off this box. Deterministic
   * per (server, seed) — the same contract always wants the same document, and
   * it's always a real, subject-bearing file (never an easter egg). Returns
   * undefined only if the box somehow has no ordinary files.
   */
  targetFileFor(server: WorldServer, seed: string): ServerFile | undefined {
    const pool = this.filesFor(server).filter((f) => !f.isEasterEgg && f.subject);
    if (pool.length === 0) return undefined;
    const idx = hashString(`${server.id}:${seed}`) % pool.length;
    return pool[idx];
  },

  /** The player's own gateway filesystem — read-only flavour for the console. */
  gatewayFiles(): ServerFile[] {
    return GATEWAY_FILES;
  },
};

const GATEWAY_FILES: ServerFile[] = [
  {
    name: 'readme.txt', sizeKb: 2, kind: 'file', saleValue: 0,
    contents:
      'PHANTOM NODE — gateway gw-0001\n' + rule() +
      '\nThis box was not issued to you. It was taken.\nThe previous operator left in a hurry. Some of their\nfiles are still here. Some of their debts might be too.\n\ntype `help` for the command list.',
  },
  {
    name: 'todo.txt', sizeKb: 1, kind: 'file', saleValue: 0,
    contents:
      'todo\n' + rule() +
      '\n [x] steal a gateway\n [ ] pay off the broker\n [ ] find out who GHOST_7 is\n [ ] stop reusing the same bounce route (they can SEE it)\n [ ] delete this file',
  },
  {
    // The previous owner's last session, oldest line first — a night's work
    // read back in order: check the box, kit up, build a route, do the job,
    // scrub behind him, then go looking for her and stop being careful.
    //
    // Every line is a form THIS shell actually accepts (`help` is the list),
    // so the file doubles as the console's tutorial without being one — a
    // player who types any of it gets a real answer rather than a punchline.
    // Deliberately NOT in here: any egg trigger the shell keeps off Tab
    // completion, and any of his debug hook codes. Those are guessed, and a
    // file on the desk handing them over would end the guessing (§5.15/§5.16;
    // asserted in FileSystemEngine.test.ts). `rm -rf --no-preserve-root /` is
    // the near-miss, not the code: this shell refuses that spelling.
    name: '.bash_history', sizeKb: 2, kind: 'file', saleValue: 0,
    contents: [
      'ls -a',
      'cat readme.txt',
      'status',
      'wallet',
      'tools',
      'buy log-3',
      'upgrade encryption',
      'upgrade sensor',
      'ifconfig',
      'scan',
      'mission list',
      'mission accept m-4417',
      'bounce clear',
      'bounce add isp-alpha',
      'bounce add acad-poly',
      'bounce add darknet-shade',
      'bounce show',
      'connect',
      'run disrupt',
      'scrub darknet-shade',
      'scrub acad-poly',
      'scrub isp-alpha',
      'vault',
      'alias burn = "scrub darknet-shade; scrub acad-poly; scrub isp-alpha"',
      'intel',
      'whois ghost_7',
      'enum gov-fsb',
      'bounce clear',
      'bounce add darknet-void',
      'bounce add gov-fsb',
      'connect',
      'ps',
      'sudo',
      'rm -rf --no-preserve-root /',
      'echo three routes and she was already sitting on the second one',
      'echo never run the same hops twice. she counts them.',
      'echo if you are reading this the box is yours now. sorry about the debts.',
      'clear',
      'exit',
    ].join('\n'),
  },
  {
    name: 'wallet.dat', sizeKb: 1, kind: 'file', saleValue: 0,
    contents:
      '[encrypted wallet]\n' + rule() +
      '\n  not yours. yet.\n  seed phrase is NOT stored here (nice try).',
  },
  {
    name: '.phantom', sizeKb: 1, kind: 'file', isEasterEgg: true, saleValue: 0,
    contents:
      'you found the backdoor.\n' + rule() +
      '\nor rather — it found you the moment you booted.\nPHANTOM is still running. `ps` won\'t show it.\nsee you on gov-fsb.\n  — GHOST_7',
  },
];
