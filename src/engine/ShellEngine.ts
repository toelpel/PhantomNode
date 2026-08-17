import type { WorldServer } from '../types/network';
import type { ServerFile } from '../types/filesystem';
import type { CheatDef, CheatOutcome } from '../types/cheat';
import type { FxCueId } from '../types/fx';
import type { ShellEggDef } from '../types/shellEgg';
import type { SystemImage } from '../types/cold';
import type { AppType } from '../types/game';
import { ColdEngine, COLD_JOB_CAP } from './ColdEngine';
import { FileSystemEngine } from './FileSystemEngine';
import { PingEngine } from './PingEngine';
import type { PingLine } from './PingEngine';
import { RequirementsEngine } from './RequirementsEngine';
import { VendorEngine } from './VendorEngine';
import { IntelEngine } from './IntelEngine';
import { SentinelEngine } from './SentinelEngine';
import { getPopulation } from './IdentityEngine';
import type { IntelDossier } from '../types/intel';
import { SOFTWARE_CATALOG } from '../data/software';
import { HARDWARE_CAPS } from '../store/playerStore';
import { useUIStore } from '../store/uiStore';
import { CheatEngine } from './CheatEngine';
import { EggEngine } from './EggEngine';
import { FORTUNES, cowsay } from '../data/shellEggs';
import { useGameStore } from '../store/gameStore';
import { usePlayerStore } from '../store/playerStore';
import { useNetworkStore } from '../store/networkStore';
import { useCheatStore } from '../store/cheatStore';
import { useEggStore } from '../store/eggStore';

export type ShellTone =
  | 'default'
  | 'muted'
  | 'accent'
  | 'primary'
  | 'danger'
  | 'egg';

export interface ShellLine {
  text: string;
  tone?: ShellTone;
}

/**
 * A gameplay intent the shell RETURNS for the caller to apply (#208). The engine
 * stays pure — it validates against live state and hands back the intent + the
 * confirmation lines, but performs no store mutation itself, exactly like the
 * existing `download` / `disconnect` / `cold.exploit` intents. The Terminal maps
 * each kind to the store call a button already uses, so nothing becomes
 * terminal-only and the mouse stays the source of truth (House Rule §10).
 */
export type ShellAction =
  | { kind: 'openApp'; app: AppType }
  | { kind: 'acceptMission'; id: string }
  | { kind: 'dropMission'; id: string }
  | { kind: 'bounceAdd'; host: string }
  | { kind: 'bounceDrop'; host: string }
  | { kind: 'bounceClear' }
  | { kind: 'connect'; missionId: string | null }
  | { kind: 'buySoftware'; id: string }
  | { kind: 'upgradeHardware'; slot: HwSlot }
  | { kind: 'scrub'; host: string }
  | { kind: 'startColdJob'; host: string }
  | { kind: 'setAlias'; name: string; body: string }
  | { kind: 'removeAlias'; name: string }
  | { kind: 'deployDisrupt'; version: number };

/** The hardware axes `upgrade <axis>` can raise. */
export type HwSlot = keyof typeof HARDWARE_CAPS;

export interface ShellResult {
  lines: ShellLine[];
  /** Wipe the scrollback. */
  clear?: boolean;
  /** A gameplay action the caller dispatches to the matching store call. */
  action?: ShellAction;
  /**
   * Sub-commands the caller must run sequentially — an expanded alias (#208).
   * The caller runs each through the full pipeline (so intra-alias state changes
   * are visible to later commands) with a depth cap against runaway recursion.
   */
  expand?: string[];
  /** Remote mode: the file the player asked to download. */
  download?: ServerFile;
  /** Remote mode: player typed `disconnect`. */
  disconnect?: boolean;
  /**
   * A visual cue to play. The shell resolves it and hands it over; deciding
   * whether it may draw is `FxEngine`'s job and rendering it is the FX layer's,
   * so this module still writes to nothing but its own return value.
   */
  fx?: FxCueId;
  /**
   * Milliseconds to wait before each line appears, for a cue that reveals a
   * transcript one line at a time (`ping_stream`). Aligned with `lines`.
   *
   * The engine owns this rather than the terminal because the pacing has to
   * agree with the numbers inside the text — a ping whose gaps are a fixed
   * script is quoting one latency and performing another.
   */
  streamGaps?: number[];
  /**
   * Cold-approach side effects. The shell stays pure — it reports what the
   * command *was* and what it exposed, and the caller charges the noise, banks
   * the evidence and moves the browser.
   */
  cold?: {
    /** Enumeration noise this command made. */
    noise?: number;
    /** This command pulled a file, so the next read costs more. */
    read?: boolean;
    /** Chain link whose evidence this command just put in the player's hands. */
    banked?: string;
    /** The player asked to build the exploit from what they have. */
    exploit?: boolean;
    /** Where the working directory ended up (`cd`, and `ls <dir>`). */
    cwd?: string;
  };
}

export type ShellMode = 'gateway' | 'remote' | 'cold';

export interface ShellContext {
  mode: ShellMode;
  /** Present in remote mode — the box you're logged into. */
  server?: WorldServer | null;
  /** Present in cold mode — the captured image being enumerated offline. */
  image?: SystemImage | null;
  /** Present in cold mode — the player's standing against that image. */
  cold?: { found: string[]; cwd: string; noise: number; reads?: number };
}

const line = (text: string, tone?: ShellTone): ShellLine => ({ text, tone });
const RULE = '─'.repeat(52);

/**
 * Land an egg the command switch answers: record the discovery, apply whatever
 * consequence it carries, and hand back its cue plus any note worth printing.
 *
 * The switch keeps its own lines — this catalog contributes the cue and the
 * collection record, not the prose. Eggs whose trigger is *not* already a
 * command are answered by the catalog instead; see `runEgg`.
 */
function land(id: string): { fx?: FxCueId; note?: string } {
  const def = EggEngine.byId(id);
  if (!def) return {};
  const outcome = useEggStore.getState().land(def);
  return { fx: def.cue, note: outcome.note };
}

/** A landed note, rendered as the shell's own aside. */
function noteLines(note: string | undefined): ShellLine[] {
  return note ? [line('', 'muted'), line(`  → ${note}`, 'primary')] : [];
}

// ── shared command implementations ──────────────────────────────────────────

function catFile(files: ServerFile[], arg: string | undefined): ShellLine[] {
  if (!arg) return [line('cat: missing file operand', 'danger')];
  const f = files.find((x) => x.name.toLowerCase() === arg.toLowerCase());
  if (!f) return [line(`cat: ${arg}: No such file or directory`, 'danger')];
  const body = f.contents.split('\n').map((t) => line(t, f.isEasterEgg ? 'egg' : 'muted'));
  if (f.isEasterEgg) body.push(line('  ✶ [easter egg — a reference is hidden here]', 'egg'));
  return body;
}

function lsFiles(files: ServerFile[], showHidden: boolean): ShellLine[] {
  const visible = files.filter((f) => showHidden || !f.name.startsWith('.'));
  if (visible.length === 0) return [line('(empty)', 'muted')];
  return visible.map((f) =>
    line(
      `  ${f.name.padEnd(30)} ${String(f.sizeKb).padStart(7)} KB`,
      f.isEasterEgg && showHidden ? 'egg' : 'default',
    ),
  );
}

/**
 * The tick past which `uptime` stops answering about your session.
 *
 * ~2500 ticks is deep enough into a run that a player asking has been here a
 * while, and the line lands as a thing they noticed rather than a thing they
 * were shown.
 */
const UPTIME_EGG_TICK = 2500;

// ── /dev/ ───────────────────────────────────────────────────────────────────

function devListing(): ShellLine[] {
  return [
    line('/dev:', 'muted'),
    line('  null                              0 KB'),
    line('  urandom                           ∞ KB'),
    line('  phantom                           ? KB', 'egg'),
  ];
}

/** Garbage that looks like a terminal being handed bytes it should not render. */
function urandomFlood(seed: number): ShellLine[] {
  const glyphs = '▓▒░█▄▀■◆◇◈☰☱☲☳╬╫╪┼┴┬├┤·˙¨°ªº¬½¼¡«»‡†•¶§±÷×øþðæßµ¢£¥€@#$%&*<>?/\\|~^';
  const out: ShellLine[] = [];
  let x = seed || 1;
  for (let r = 0; r < 14; r++) {
    let s = '';
    for (let c = 0; c < 72; c++) {
      // xorshift — deterministic per seed, so the same frame renders the same
      // wall twice and a test can assert on it.
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      s += glyphs[Math.abs(x) % glyphs.length];
    }
    out.push(line(s, r % 3 === 0 ? 'danger' : 'muted'));
  }
  return out;
}

/** `cat /dev/<thing>`. Returns null for anything that is not one of the three. */
function devFile(arg: string | undefined): ShellResult | null {
  if (!arg) return null;
  const name = arg.toLowerCase();
  if (name === '/dev/null') {
    return { lines: [line('', 'muted')] };
  }
  if (name === '/dev/urandom' || name === '/dev/random') {
    const def = EggEngine.byId('dev-urandom');
    if (def) useEggStore.getState().land(def);
    return {
      fx: 'urandom',
      lines: [
        ...urandomFlood(useGameStore.getState().clock.tick + 7),
        line('', 'muted'),
        line('^C', 'danger'),
        line('your terminal will render any byte you hand it, including the', 'muted'),
        line('ones that reprogram your terminal.', 'muted'),
      ],
    };
  }
  if (name === '/dev/phantom') {
    return {
      lines: [
        line('cat: /dev/phantom: Device or resource busy', 'danger'),
        line('', 'muted'),
        line('something else has it open.', 'egg'),
      ],
    };
  }
  return null;
}

// ── catalog-answered eggs ───────────────────────────────────────────────────

/**
 * Eggs whose trigger is not already a shell command. The catalog owns their
 * prose; the few that need live state (a process table, a fortune, a cow) build
 * their lines here instead of carrying a static `response`.
 */
function runEgg(def: ShellEggDef, raw: string): ShellResult {
  const outcome = useEggStore.getState().land(def);
  const tail = noteLines(outcome.note);

  switch (def.id) {
    case 'top':
      return { fx: def.cue, lines: [...processTable(), ...tail] };
    case 'cowsay':
      return { lines: cowsay(EggEngine.argOf(def, raw)).map((t) => line(t, 'egg')) };
    case 'fortune': {
      const tick = useGameStore.getState().clock.tick;
      return {
        lines: [
          line(FORTUNES[tick % FORTUNES.length]!, 'egg'),
          line('', 'muted'),
          line('  — /usr/share/fortune/phantom', 'muted'),
        ],
      };
    }
    case 'whois-phantom':
      // The lines come back normally; the `whois_takeover` cue is what makes the
      // Terminal render them one character at a time and lock input for the
      // duration. If the cue is refused (reduced motion, screen effects off),
      // the record simply prints — the content is never the thing that degrades.
      return { fx: def.cue, lines: whoisPhantomLines() };
    default:
      return {
        fx: def.cue,
        lines: [...(def.response ?? []).map((t) => line(t, 'egg')), ...tail],
      };
  }
}

/**
 * The process table `top` prints.
 *
 * The last row is the whole Phantom Node arc, stated inside an ordinary system
 * tool with no exposition and no mail. `.phantom` has been claiming PHANTOM is
 * still running since Phase 2; this is the first place the machine agrees.
 */
function processTable(): ShellLine[] {
  const p = usePlayerStore.getState();
  const g = useGameStore.getState();
  const load = (0.4 + (g.clock.tick % 17) / 20).toFixed(2);
  return [
    line(`top - tick ${g.clock.tick}, load average: ${load}`, 'muted'),
    line(`Tasks: 5 total, 1 running, 4 sleeping`, 'muted'),
    line(`Mem: ${p.hardware.ramGb}G total`, 'muted'),
    line(RULE, 'muted'),
    line('  PID  USER      %CPU  %MEM  COMMAND', 'accent'),
    line('    1  root       0.0   0.1  /sbin/phantom-init'),
    line('   42  phantom    2.4   6.8  gateway.exe'),
    line('  128  root       0.7   1.1  trace-monitor --passive'),
    line('  256  phantom    1.1   2.0  bounce-daemon'),
    line('  ???  ?????      0.0   ?.?  [PHANTOM]', 'egg'),
    line(RULE, 'muted'),
    line('  the last one has no owner and no memory figure.', 'muted'),
    line('  `kill` works. it does not help.', 'muted'),
  ];
}

// ── gateway commands ────────────────────────────────────────────────────────

/**
 * App names (and their obvious synonyms) `open <app>` accepts → the AppType the
 * store opens. The keys double as the Tab-completion candidates for `open`, so
 * every completion is a name the command actually resolves.
 */
/**
 * Exported so a test can assert that EVERY app is reachable from the shell.
 * §7 promises the Terminal mirrors every UI action, and an app that ships
 * without an alias here quietly breaks that promise — `finance` and
 * `notifications` both did until the gap was noticed by hand.
 */
export const APP_ALIASES: Record<string, AppType> = {
  netmap: 'netmap', net: 'netmap', map: 'netmap',
  missions: 'missions', mission: 'missions', contracts: 'missions', contract: 'missions',
  store: 'store', darkmarket: 'store', darknet: 'store', software: 'store', shop: 'store',
  hardware: 'hardware', gateway: 'hardware', rig: 'hardware',
  market: 'stocks', stocks: 'stocks',
  vault: 'vault',
  finance: 'finance', ledger: 'finance', money: 'finance', rent: 'finance',
  logs: 'logs', logviewer: 'logs', logscrub: 'logs',
  irc: 'irc', chat: 'irc',
  mail: 'mail', inbox: 'mail',
  intel: 'intel',
  investigation: 'investigation', investigate: 'investigation',
  achievements: 'achievements', trophies: 'achievements',
  music: 'music', tracker: 'music',
  terminal: 'terminal', console: 'terminal',
  notifications: 'notifications', notices: 'notifications',
};

/** The canonical app names offered by `open` help + Tab completion. */
const OPEN_APP_NAMES = [
  'netmap', 'missions', 'store', 'hardware', 'market', 'vault', 'ledger',
  'intel', 'logs', 'irc', 'mail', 'music', 'notices',
];

/** Commands whose first argument is an app name (completed against APP_ALIASES). */
const APP_ARG_COMMANDS = new Set(['open']);

/** Friendly `upgrade <axis>` names → the hardware slot they raise. */
const UPGRADE_ALIASES: Record<string, HwSlot> = {
  cpu: 'cpuLevel', cpulevel: 'cpuLevel',
  cpuslots: 'cpuSlots', slots: 'cpuSlots',
  ram: 'ramGb', memory: 'ramGb',
  modem: 'modemSpeed', bandwidth: 'modemSpeed', bw: 'modemSpeed',
  gpu: 'gpu',
  scanner: 'scanner', scan: 'scanner',
  sensor: 'sensor',
  encryption: 'encryption', crypto: 'encryption', enc: 'encryption',
  soundcard: 'soundcard', sound: 'soundcard',
};

/** The canonical `upgrade` axis names offered in help + Tab completion. */
const UPGRADE_AXIS_NAMES = [
  'cpu', 'ram', 'modem', 'gpu', 'scanner', 'sensor', 'encryption', 'soundcard',
];

/** Commands whose first argument is a host id (completed against discovered hosts). */
const HOST_ARG_COMMANDS = new Set(['scrub', 'enum']);

/** Commands whose argument is a captured person (completed against dossier ids). */
const INTEL_ARG_COMMANDS = new Set(['whois', 'trace', 'dossier']);

/**
 * Read-only listings whose output may be piped into `grep`. Deliberately a
 * whitelist: a pipe filters *lines*, it is not a general shell, and only a verb
 * that already just prints can be the left side (no write ever rides a pipe).
 */
const PIPE_SOURCES = new Set([
  'scan', 'nmap', 'targets', 'tools', 'software', 'vault', 'intel',
  'mission', 'contracts', 'ps', 'status', 'rep', 'wallet', 'cash', 'balance',
]);

/** Load every dossier the player has captured, freshest-first. */
function capturedDossiers(): IntelDossier[] {
  return IntelEngine.dossiersFrom(
    usePlayerStore.getState().capturedIntel,
    getPopulation(),
  );
}

/**
 * Resolve a captured person the player typed — by exact identity id (first
 * token) or by a case-insensitive name substring (the joined query). Returns
 * null when nothing captured matches.
 */
function resolveDossier(dossiers: IntelDossier[], tokens: string[]): IntelDossier | null {
  if (tokens.length === 0) return null;
  const id = (tokens[0] ?? '').toLowerCase();
  const name = tokens.join(' ').toLowerCase();
  return (
    dossiers.find((d) => d.identity.id.toLowerCase() === id) ??
    dossiers.find((d) => d.identity.name.toLowerCase().includes(name)) ??
    null
  );
}

/** The record summary for a dossier — only the kinds actually seen. */
function dossierLines(d: IntelDossier): ShellLine[] {
  const out: ShellLine[] = [
    line(`◈ ${d.identity.name}  (age ${d.identity.age})`, 'accent'),
    line(`  id ${d.identity.id}`, 'muted'),
  ];
  if (d.civil) {
    out.push(
      line(
        `  civil     ssn ${d.civil.ssn} · dob ${d.civil.dob} · ${d.civil.status}${d.civil.deceased ? ' · DECEASED' : ''}`,
      ),
    );
  }
  if (d.criminal) {
    const cs = d.criminal.convictions;
    out.push(
      line(
        `  criminal  ${cs.length === 0 ? 'no convictions' : cs.map((c) => `${c.charge} (${c.year})`).join(', ')}`,
      ),
    );
  }
  if (d.academic) {
    out.push(
      line(
        `  academic  ${d.academic.hasDegree ? d.academic.degreeClass ?? 'degree' : 'no degree'}`,
      ),
    );
  }
  if (d.financial) {
    out.push(
      line(
        `  financial bank ${d.financial.bankServerId} · balance ¢${d.financial.balance.toLocaleString()} · ${d.financial.history.length} transfer(s)`,
      ),
    );
  }
  out.push(line(`  seen on: ${d.hosts.join(', ')}`, 'muted'));
  return out;
}

/** A one-line danger result carrying no action — the inert-by-construction guard. */
function fail(text: string): ShellResult {
  return { lines: [line(text, 'danger')] };
}

/**
 * Resolve a host the player typed — by id (first token) or by full name (the
 * joined args, since names have spaces) — but only among DISCOVERED servers. A
 * bounce route can't run through a node you haven't found yet.
 */
function resolveHost(
  net: ReturnType<typeof useNetworkStore.getState>,
  tokens: string[],
): WorldServer | null {
  if (tokens.length === 0) return null;
  const known = new Set(net.discoveredServerIds);
  const id = (tokens[0] ?? '').toLowerCase();
  const name = tokens.join(' ').toLowerCase();
  return (
    net.servers.find(
      (s) =>
        known.has(s.id) &&
        (s.id.toLowerCase() === id || s.name.toLowerCase() === name),
    ) ?? null
  );
}

/**
 * `ping` — a real diagnostic, and exactly one address where it is not.
 *
 * For most of this project's life the reverse was true: `ping` was an easter
 * egg wearing a command, and it fired on every argument, so asking an ordinary
 * question got you a punchline you could not tell apart from the tool. The
 * measurement lives in `PingEngine` (pure); this adapter reads the world,
 * chooses the tone, and owns the one branch that is a joke.
 *
 * Nothing here charges trace, heat or a footprint, and nothing here discovers
 * anything. Those are absences by design, not oversights — see PingEngine.
 */
function runPing(
  args: string[],
  net: ReturnType<typeof useNetworkStore.getState>,
): ShellResult {
  const verdict = PingEngine.classify(args, {
    servers: net.servers,
    discoveredIds: net.discoveredServerIds,
    worldSeed: net.worldSeed,
  });
  const head = PingEngine.transcript(verdict);

  // A usage or lookup failure is one line and has nothing to pace.
  if (verdict.kind === 'usage' || verdict.kind === 'unknown') {
    return { lines: head.map((l) => line(l.text, 'danger')) };
  }

  if (verdict.kind !== 'special') {
    return {
      // Terminal-scoped: replies arrive one at a time, because that is what a
      // ping IS. The gaps come from the measurement, so the pacing and the
      // numbers in the text are the same statement.
      fx: 'ping_stream',
      streamGaps: PingEngine.streamGaps(head),
      lines: head.map((l) => line(l.text, l.reply ? 'default' : 'muted')),
    };
  }

  // One address in the catalog answers from live state and is built below.
  // Every other one is prose the catalog already holds.
  if (!verdict.def.reply) return ghostReply(verdict.address, verdict.def.eggId, head);

  const { note } = land(verdict.def.eggId);
  const paced: PingLine[] = [
    ...head,
    ...noteLines(note).map((l): PingLine => ({ text: l.text })),
  ];
  return {
    fx: 'ping_stream',
    streamGaps: PingEngine.streamGaps(paced),
    lines: [
      ...head.map((l) => line(l.text, specialTone(l.text))),
      ...noteLines(note),
    ],
  };
}

/**
 * Tone for a special address's transcript, decided by INDENTATION.
 *
 * Machine output sits at column zero and stays muted so it reads as output;
 * the commentary underneath is indented, and takes the egg colour every other
 * entry in the catalog uses.
 *
 * Deliberately not a regex over the prose. The first version sniffed for
 * `PING` / `64 bytes` / `packets transmitted`, which meant every new address
 * was a fresh chance to mis-tone its own output — and the nmap block on
 * 10.2.2.2 duly came out amber while the statistics line beneath it did not,
 * inside one transcript. Indentation is a convention the data already follows
 * and a test can hold it to.
 */
function specialTone(text: string): ShellTone {
  if (!text.trim()) return 'muted';
  return text.startsWith('  ') ? 'egg' : 'muted';
}

/**
 * The loopback answer.
 *
 * Loopback is the address that means *this machine*: by definition nothing
 * else can reach it, which is why it is the right and only home for a reply
 * that never travelled. The joke used to fire on every ping and therefore was
 * not a discovery at all.
 */
function ghostReply(address: string, eggId: string, head: PingLine[]): ShellResult {
  const { note } = land(eggId);
  // Read fresh: `net` was captured before `land` set the mark, and zustand
  // hands `set` a new state object, so an outer snapshot is the stale previous
  // value (usually null). The ttl=0 line quotes this IP.
  const echo = useNetworkStore.getState().mapMark;

  const paced: PingLine[] = [
    ...head,
    { text: `64 bytes from ${address}: icmp_seq=1 ttl=64  time=0.0 ms`, ms: 20 },
    { text: `64 bytes from ${address}: icmp_seq=2 ttl=64  time=0.0 ms`, ms: 20 },
    { text: `64 bytes from ${address}: icmp_seq=3 ttl=64  time=0.0 ms`, ms: 20 },
    // The one that pops: same transcript, different `from`, and a hop count
    // that says it crossed nothing to get here.
    { text: `64 bytes from ${echo?.ip ?? address}: icmp_seq=4 ttl=0   time=0.0 ms`, ms: 300 },
    { text: '' },
    { text: `--- ${address} ping statistics ---` },
    // Four out, five back. The count is the tell, stated in the one place a
    // player checks without being told to.
    { text: '4 packets transmitted, 5 received' },
    { text: '' },
    { text: 'loopback is the address that means this machine.' },
    { text: 'nothing else can reach it. something did.' },
    { text: 'a hop count of zero means it never travelled.' },
    { text: 'it was already here.' },
  ];

  const tone = (t: string): ShellTone => {
    if (t.startsWith('PING') || t.startsWith('---') || t.includes('packets transmitted')) {
      return 'muted';
    }
    return t.includes('ttl=0 ') || !t.startsWith('64 bytes') ? 'egg' : 'muted';
  };

  // The landed note rides along as paced lines rather than being appended
  // afterwards, so `streamGaps` stays aligned with `lines` one-to-one.
  const lines: ShellLine[] = [
    ...paced.map((l) => line(l.text, tone(l.text))),
    ...noteLines(note),
  ];
  const gaps = PingEngine.streamGaps([
    ...paced,
    ...noteLines(note).map((l): PingLine => ({ text: l.text })),
  ]);

  return { fx: 'ping_stream', streamGaps: gaps, lines };
}

function runGateway(cmd: string, args: string[]): ShellResult {
  const g = useGameStore.getState();
  const p = usePlayerStore.getState();
  const net = useNetworkStore.getState();
  const files = FileSystemEngine.gatewayFiles();
  const arg = args[0];

  switch (cmd) {
    case 'help':
      return {
        lines: [
          line('available commands', 'accent'),
          line(RULE, 'muted'),
          line('navigate', 'accent'),
          line('  open <app>        open/focus an app (netmap · missions · store …)'),
          line('economy', 'accent'),
          line('  status            rep, faction, tier'),
          line('  wallet            credits + portfolio'),
          line('  tools             installed software'),
          line('  buy <tool>        purchase software'),
          line('  upgrade <axis>    cpu · ram · modem · gpu · scanner · sensor · encryption'),
          line('route & recon', 'accent'),
          line('  scan              known servers on the map'),
          line('  ping <host|ip>    is it up, how far, how slow'),
          line('  mission list|accept <id>|drop <id>'),
          line('  bounce add|drop <host> · show · clear'),
          line('  connect [mission] start the hack on your route'),
          line('  scrub <host>      wipe your prints on a host'),
          line('  enum <host>       start a cold-approach recon job'),
          line('intel', 'accent'),
          line('  intel [filter]    everything you\'ve captured'),
          line('  whois <name>      a captured person across the databases'),
          line('  trace <name>      follow their transfer trail to counterparties'),
          line('  dossier <id>      open a captured identity by id'),
          line('  vault             stolen assets held'),
          line('  <list> | grep <term>   filter any listing (scan · vault · intel …)'),
          line('power-user', 'accent'),
          line('  run disrupt       deploy the AI-Disrupter mid-hack'),
          line('  alias name = "…"  save a ;-separated routine (persists)'),
          line('  unalias name      forget one'),
          line('system', 'accent'),
          line('  ifconfig          gateway interface + bounce route'),
          line('  ls [-a] · cat <file>   gateway files'),
          line('  whoami · ps · neofetch · motd · date · uptime'),
          line('  clear             wipe the screen'),
          line('', 'muted'),
          line('  the mouse does everything the console does. this is', 'muted'),
          line('  here for the ones who like to type. try `sudo`.', 'muted'),
        ],
      };

    case 'open': {
      const name = (arg ?? '').toLowerCase();
      if (!name) {
        return {
          lines: [
            line('open: which app? e.g. `open netmap`', 'danger'),
            line(`  ${OPEN_APP_NAMES.join(' · ')}`, 'muted'),
          ],
        };
      }
      const app = APP_ALIASES[name];
      if (!app) {
        return {
          lines: [
            line(`open: unknown app '${name}'`, 'danger'),
            line(`  try: ${OPEN_APP_NAMES.join(' · ')}`, 'muted'),
          ],
        };
      }
      return {
        lines: [line(`◈ opening ${name} …`, 'primary')],
        action: { kind: 'openApp', app },
      };
    }

    case 'mission':
    case 'contract':
    case 'contracts': {
      const sub = (args[0] ?? 'list').toLowerCase();
      if (sub === 'list' || sub === 'ls') {
        const open = g.missions.filter((m) => !m.accepted && !m.completed && !m.failed);
        if (open.length === 0) return { lines: [line('no open contracts', 'muted')] };
        return {
          lines: [
            line('open contracts', 'accent'),
            line(RULE, 'muted'),
            ...open.map((m) =>
              line(`  ${m.id.padEnd(10)} ¢${String(m.reward).padStart(6)}  ${m.title}`),
            ),
            line('  mission accept <id> to take one', 'muted'),
          ],
        };
      }
      if (sub === 'accept') {
        const id = args[1];
        if (!id) return fail('mission accept: which contract? try `mission list`');
        const m = g.missions.find((x) => x.id === id);
        if (!m) return fail(`mission accept: unknown contract '${id}'`);
        if (m.completed) return fail(`mission accept: ${id} is already completed`);
        if (m.accepted) return { lines: [line(`${id} is already your active contract`, 'muted')] };
        return {
          lines: [line(`◈ accepting ${m.title}`, 'primary')],
          action: { kind: 'acceptMission', id: m.id },
        };
      }
      if (sub === 'drop') {
        const id = args[1];
        const active = g.activeMission;
        if (!active || active.id !== id) {
          return fail(`mission drop: '${id ?? ''}' is not your active contract`);
        }
        if (active.awaitingDelivery) {
          return fail(`mission drop: ${id} is awaiting payload — deliver it or forfeit the payout`);
        }
        return {
          lines: [line(`◈ dropped ${active.title} — back on the open board`, 'primary')],
          action: { kind: 'dropMission', id },
        };
      }
      return fail(`mission: unknown subcommand '${sub}' — try list · accept <id> · drop <id>`);
    }

    case 'bounce':
    case 'route': {
      const sub = (args[0] ?? 'show').toLowerCase();
      const rest = args.slice(1);
      if (sub === 'show' || sub === 'ls') {
        const route = net.selectedRoute;
        if (route.length === 0) {
          return { lines: [line('route: empty — build one with `bounce add <host>`', 'muted')] };
        }
        return {
          lines: [
            line('bounce route', 'accent'),
            ...route.map((id, i) => {
              const s = net.servers.find((x) => x.id === id);
              const label = id === 'gateway' ? 'gateway (you)' : s?.name ?? id;
              return line(`  ${i}. ${label}`);
            }),
          ],
        };
      }
      if (sub === 'clear') {
        if (net.selectedRoute.length === 0) return { lines: [line('route already empty', 'muted')] };
        return { lines: [line('◈ route cleared', 'primary')], action: { kind: 'bounceClear' } };
      }
      if (sub === 'add') {
        const host = resolveHost(net, rest);
        if (!host) return fail(`bounce add: unknown or undiscovered host '${rest.join(' ')}'`);
        if (net.selectedRoute.includes(host.id)) {
          return { lines: [line(`${host.name} is already in the route`, 'muted')] };
        }
        return {
          lines: [line(`◈ + ${host.name} → route`, 'primary')],
          action: { kind: 'bounceAdd', host: host.id },
        };
      }
      if (sub === 'drop') {
        const host = resolveHost(net, rest);
        if (!host) return fail(`bounce drop: unknown host '${rest.join(' ')}'`);
        if (!net.selectedRoute.includes(host.id)) {
          return fail(`bounce drop: ${host.name} isn't in the route`);
        }
        return {
          lines: [line(`◈ − ${host.name}`, 'primary')],
          action: { kind: 'bounceDrop', host: host.id },
        };
      }
      return fail(`bounce: unknown subcommand '${sub}' — try add <host> · drop <host> · show · clear`);
    }

    case 'connect': {
      const route = net.selectedRoute;
      if (route.length < 2) {
        return fail('connect: no route — `bounce add <host>` first (the last hop is your target)');
      }
      let missionId: string | null;
      if (args[0]) {
        const m = g.missions.find((x) => x.id === args[0] && x.accepted);
        if (!m) return fail(`connect: '${args[0]}' is not an accepted contract`);
        missionId = m.id;
      } else {
        missionId = g.activeMission?.id ?? null;
      }
      const targetId = route[route.length - 1]!;
      const target = net.servers.find((s) => s.id === targetId);
      return {
        lines: [line(`◈ connecting → ${target?.name ?? targetId} …`, 'primary')],
        action: { kind: 'connect', missionId },
      };
    }

    case 'buy': {
      const id = args[0];
      if (!id) return fail('buy: which tool? see `tools` or `open store`');
      const def = SOFTWARE_CATALOG.find((s) => s.id === id);
      if (!def) return fail(`buy: unknown tool '${id}' — see the store`);
      if (p.software.some((s) => s.id === def.id)) {
        return { lines: [line(`you already own ${def.name}`, 'muted')] };
      }
      // The fence's terms, from the one place they are derived (#323) — the
      // terminal is a purchase surface like any other and must not quote a
      // price or a refusal the shop would disagree with.
      const offer = VendorEngine.offerFor(def, p.ethics);
      if (!offer.sellable) {
        return fail(offer.refusal ?? `buy: they won't sell you ${def.name}`);
      }
      if (g.credits < offer.price) {
        return fail(
          `buy: can't afford ${def.name} — ¢${offer.price.toLocaleString()} (you have ¢${g.credits.toLocaleString()})`,
        );
      }
      // Buying ahead of the hardware is allowed (mirrors the store's confirm),
      // but say so — an unrunnable tool is dead weight until you upgrade.
      const runnable = RequirementsEngine.canRun(def, p.hardware);
      const lines = [line(`◈ bought ${def.name} · −¢${offer.price.toLocaleString()}`, 'primary')];
      if (!runnable) {
        lines.push(line("  ⚠ your gateway can't run it yet — upgrade to deploy it", 'danger'));
      }
      return { lines, action: { kind: 'buySoftware', id: def.id } };
    }

    case 'upgrade': {
      const name = (arg ?? '').toLowerCase();
      if (!name) return fail(`upgrade: which axis? ${UPGRADE_AXIS_NAMES.join(' · ')}`);
      const slot = UPGRADE_ALIASES[name];
      if (!slot) {
        return fail(`upgrade: unknown axis '${name}' — try ${UPGRADE_AXIS_NAMES.join(' · ')}`);
      }
      if (p.hardware[slot] >= HARDWARE_CAPS[slot]) {
        return fail(`upgrade: ${name} is already maxed (${HARDWARE_CAPS[slot]})`);
      }
      const cost = p.hardwareUpgradeCost(slot);
      if (g.credits < cost) {
        return fail(
          `upgrade: can't afford ${name} — ¢${cost.toLocaleString()} (you have ¢${g.credits.toLocaleString()})`,
        );
      }
      return {
        lines: [line(`◈ upgrading ${name} · −¢${cost.toLocaleString()}`, 'primary')],
        action: { kind: 'upgradeHardware', slot },
      };
    }

    case 'scrub': {
      const host = resolveHost(net, args);
      if (!host) return fail(`scrub: unknown or undiscovered host '${args.join(' ')}'`);
      if (!host.logs.some((l) => l.player && !l.deleted)) {
        return { lines: [line(`no prints to scrub on ${host.name}`, 'muted')] };
      }
      return {
        lines: [line(`◈ scrubbing your prints on ${host.name} …`, 'primary')],
        action: { kind: 'scrub', host: host.id },
      };
    }

    case 'enum': {
      if (!useUIStore.getState().coldApproach) {
        return fail('enum: cold-approach is off — enable it in settings');
      }
      const host = resolveHost(net, args);
      if (!host) return fail(`enum: unknown or undiscovered host '${args.join(' ')}'`);
      if (host.id === 'gateway') return fail("enum: that's your own gateway");
      if (p.coldImages.some((i) => i.serverId === host.id)) {
        return fail(`enum: you already hold an image of ${host.name}`);
      }
      if (p.coldJobs.some((j) => j.serverId === host.id)) {
        return fail(`enum: a reconstruction of ${host.name} is already running`);
      }
      if (p.coldJobs.length >= COLD_JOB_CAP) {
        return fail(`enum: reconstruction queue full (${COLD_JOB_CAP}) — wait for one to finish`);
      }
      return {
        lines: [line(`◈ starting cold-approach reconstruction of ${host.name} …`, 'primary')],
        action: { kind: 'startColdJob', host: host.id },
      };
    }

    case 'alias': {
      const aliases = p.shellAliases;
      const rest = args.join(' ').trim();
      if (rest === '') {
        const names = Object.keys(aliases);
        if (names.length === 0) {
          return {
            lines: [
              line('no aliases — define one with:', 'muted'),
              line('  alias hit = "bounce add isp-alpha; connect"', 'muted'),
            ],
          };
        }
        return {
          lines: [
            line('aliases', 'accent'),
            line(RULE, 'muted'),
            ...names.sort().map((n) => line(`  ${n.padEnd(12)} = ${aliases[n]}`)),
          ],
        };
      }
      const m = rest.match(/^(\S+)\s*=\s*(.+)$/);
      if (!m) return fail('alias: usage: alias <name> = "<cmd; cmd>"');
      const name = m[1]!.toLowerCase();
      const body = m[2]!.trim().replace(/^["']|["']$/g, '');
      // An alias can never shadow a built-in or a debug hook — those resolve
      // first by design, so an alias that looked like one would silently never
      // run. Refuse it up front instead.
      if (GATEWAY_COMMANDS.includes(name) || CheatEngine.resolve(name)) {
        return fail(`alias: '${name}' is a reserved command — pick another name`);
      }
      if (!body) return fail('alias: empty body');
      return {
        lines: [line(`◈ alias ${name} = ${body}`, 'primary')],
        action: { kind: 'setAlias', name, body },
      };
    }

    case 'unalias': {
      const name = (arg ?? '').toLowerCase();
      if (!name) return fail('unalias: which alias?');
      if (!p.shellAliases[name]) return fail(`unalias: no such alias '${name}'`);
      return {
        lines: [line(`◈ removed alias ${name}`, 'primary')],
        action: { kind: 'removeAlias', name },
      };
    }

    case 'run': {
      // The only tool with a LIVE in-hack deploy is the AI-Disrupter (the HUD
      // panic button). There is no drag-onto-a-tile affordance to mirror, so
      // `run` mirrors exactly that one deploy — anything else is a loadout
      // decision made before you connect (House Rule §10).
      const what = (arg ?? '').toLowerCase();
      const session = net.session;
      if (!session) return fail('run: not connected — start a hack first');
      const isDisrupter = ['disrupt', 'disrupter', 'ai', 'ai-disrupter', 'ai-1', 'ai-2'].includes(what);
      if (!isDisrupter) {
        return fail(
          `run: '${what || '?'}' isn't deployable mid-hack — bring it in your loadout before you connect. Only the AI-Disrupter deploys live: \`run disrupt\``,
        );
      }
      if (!session.sentinel) return fail('run: no sentinel on this target — nothing to disrupt');
      const disrupter = p.usableSoftware('ai_disrupter')[0];
      if (!disrupter) return fail("run: no AI-Disrupter in this loadout");
      if (!SentinelEngine.canDisrupt(session.sentinel, net.currentTick)) {
        return fail('run: AI-Disrupter is recharging');
      }
      return {
        lines: [line('⚡ deploying AI-Disrupter …', 'primary')],
        action: { kind: 'deployDisrupt', version: disrupter.version },
      };
    }

    case 'intel': {
      const dossiers = capturedDossiers();
      const facts = p.capturedFacts;
      const filter = args.join(' ').toLowerCase();
      const people = filter
        ? dossiers.filter(
            (d) =>
              d.identity.name.toLowerCase().includes(filter) ||
              d.hosts.some((h) => h.toLowerCase().includes(filter)),
          )
        : dossiers;
      const facs = filter
        ? facts.filter(
            (f) =>
              f.serverName.toLowerCase().includes(filter) ||
              f.value.toLowerCase().includes(filter),
          )
        : facts;
      if (people.length === 0 && facs.length === 0) {
        return {
          lines: [
            line(
              filter
                ? `no captured intel matches '${filter}'`
                : 'nothing on record — read some records (or run a cold approach) first',
              'muted',
            ),
          ],
        };
      }
      const out: ShellLine[] = [line('◈ CAPTURED INTEL', 'accent'), line(RULE, 'muted')];
      if (people.length > 0) {
        out.push(line(`people (${people.length})`, 'accent'));
        for (const d of people) {
          out.push(
            line(
              `  ${d.identity.name.padEnd(22)} [${d.seenKinds.join('·')}] · ${d.hosts.length} host${d.hosts.length === 1 ? '' : 's'}`,
            ),
          );
        }
      }
      if (facs.length > 0) {
        out.push(line(`facts (${facs.length})`, 'accent'));
        for (const f of facs) {
          out.push(line(`  ${f.serverName.padEnd(20)} ${f.kind.toUpperCase().padEnd(6)} ${f.value}`));
        }
      }
      out.push(line('  whois <name> · trace <name> · dossier <id>', 'muted'));
      return { lines: out };
    }

    case 'whois': {
      if (args.length === 0) return fail('whois: which person? try `intel` for the list');
      const d = resolveDossier(capturedDossiers(), args);
      if (!d) return { lines: [line(`whois: nothing captured on '${args.join(' ')}'`, 'muted')] };
      return { lines: dossierLines(d) };
    }

    case 'dossier': {
      if (args.length === 0) return fail('dossier: which id? try `intel` for the list');
      const d = resolveDossier(capturedDossiers(), args);
      if (!d) return { lines: [line(`dossier: no captured identity '${args.join(' ')}'`, 'muted')] };
      return { lines: dossierLines(d) };
    }

    case 'trace': {
      if (args.length === 0) return fail('trace: which person? try `intel` for the list');
      const dossiers = capturedDossiers();
      const d = resolveDossier(dossiers, args);
      if (!d) return { lines: [line(`trace: nothing captured on '${args.join(' ')}'`, 'muted')] };
      if (!d.financial) {
        return {
          lines: [
            line(
              `trace: no financial record captured for ${d.identity.name} — read their bank record first`,
              'muted',
            ),
          ],
        };
      }
      // Resolve each counterparty: one whose record you've read is named; one you
      // haven't is a raw id — the shell showing you where the graph runs dry.
      const byId = new Map(dossiers.map((x) => [x.identity.id, x]));
      const trail = d.financial.history;
      if (trail.length === 0) {
        return { lines: [line(`◈ TRACE ${d.identity.name} — no transfers on file`, 'accent')] };
      }
      const out: ShellLine[] = [
        line(`◈ TRACE ${d.identity.name} — transfer trail`, 'accent'),
        line(RULE, 'muted'),
      ];
      let anyUnknown = false;
      for (const t of trail) {
        const known = byId.get(t.counterpartyId);
        const who = known ? known.identity.name : t.counterpartyId;
        if (!known) anyUnknown = true;
        const arrow = t.direction === 'to' ? '→' : '←';
        out.push(
          line(
            `  ${arrow} ¢${t.amount.toLocaleString().padStart(9)} ${t.direction} ${who}`,
            known ? 'primary' : 'muted',
          ),
        );
      }
      if (anyUnknown) {
        out.push(line('  raw ids are counterparties you haven\'t read — hack them to resolve', 'muted'));
      }
      return { lines: out };
    }

    case 'ls':
      // `/dev/` exists so `cat /dev/urandom` is reachable by exploring rather
      // than by already knowing the answer — and so the third entry is found
      // by somebody who was only looking for the second.
      if (arg && /^\/dev\/?$/.test(arg)) return { lines: devListing() };
      return { lines: lsFiles(files, args.includes('-a')) };
    case 'cat':
    case 'less':
    case 'more': {
      const dev = devFile(arg);
      if (dev) return dev;
      return { lines: catFile(files, arg) };
    }

    case 'whoami':
      return { lines: [line('phantom', 'primary')] };
    case 'hostname':
      return { lines: [line('gw-0001')] };
    case 'id':
      return { lines: [line('uid=0(root) gid=0(root) groups=0(root),13(phantom)')] };
    case 'pwd':
      return { lines: [line('/root')] };

    case 'status':
    case 'rep': {
      const tier = ratingTier(p.rating);
      // The mark is stated here as well as in the load list and the trophy
      // case. One screen is a place a player does not look, and `status` is
      // where you ask the machine what state it is in.
      const mark = CheatEngine.markLabel(useCheatStore.getState().mark);
      return {
        lines: [
          line(`identity   phantom`, 'muted'),
          line(`rating     ${p.rating}  (${tier})`, 'accent'),
          line(`faction    ${factionLabel(p.faction)}`),
          line(`hacks      ${p.totalHacks} · trace-escapes ${p.totalTraceEscapes}`, 'muted'),
          ...(mark
            ? [
                line(`integrity  ${mark}`, 'egg'),
                line(`           nothing is disabled. it is a record, not a penalty.`, 'muted'),
              ]
            : []),
        ],
      };
    }

    case 'wallet':
    case 'cash':
    case 'balance': {
      const port = p.portfolioValue();
      return {
        lines: [
          line(`credits    ¢${g.credits.toLocaleString()}`, 'primary'),
          line(`portfolio  ¢${port.toLocaleString()}`, 'muted'),
          line(`vault      ${p.vault.length} asset(s)`, 'muted'),
        ],
      };
    }

    case 'tools':
    case 'software': {
      const hw = p.hardware;
      return {
        lines: [
          line('installed software', 'accent'),
          line(RULE, 'muted'),
          ...p.software.map((s) => {
            const demands = RequirementsEngine.demands(s);
            const cost = (Object.keys(demands) as Array<keyof typeof demands>)
              .map((axis) => `${RequirementsEngine.AXIS_LABEL[axis]}${demands[axis]}`)
              .join(' ');
            const runs = RequirementsEngine.canRun(s, hw);
            return line(
              `  ${(s.name + ' v' + s.version).padEnd(26)} ${cost.padEnd(16)} ${runs ? '✓ runs' : '⚠ needs upgrade'}`,
              runs ? 'default' : 'danger',
            );
          }),
          line('  buy <id> to purchase · upgrade <axis> to make one run', 'muted'),
        ],
      };
    }

    case 'vault': {
      const assets = usePlayerStore.getState().vault;
      if (assets.length === 0) {
        return { lines: [line('vault empty — nothing stolen yet', 'muted')] };
      }
      return {
        lines: [
          line('vault — stolen assets', 'accent'),
          line(RULE, 'muted'),
          ...assets.map((a) => {
            const status = a.sold
              ? 'SOLD'
              : a.delivered
                ? 'DELIVERED'
                : a.used
                  ? 'USED'
                  : a.flooded
                    ? 'flooded'
                    : `¢${a.saleValue.toLocaleString()}`;
            return line(`  ${a.filename.padEnd(34)} [${a.kind}] ${status}`);
          }),
        ],
      };
    }

    case 'ps':
      return {
        lines: [
          line('  PID  CMD', 'muted'),
          line('    1  /sbin/phantom-init'),
          line('   42  gateway.exe'),
          line('  128  trace-monitor --passive'),
          line('  256  bounce-daemon'),
          line('  ???  [PHANTOM]   <hidden>', 'egg'),
        ],
      };

    case 'kill': {
      // The one process worth killing comes straight back with a new PID. No
      // mail, no toast, no story beat — just a machine declining to explain
      // itself, which says more than a paragraph would.
      const pid = (useGameStore.getState().clock.tick * 37) % 9000 + 1000;
      if (!arg) return { lines: [line('kill: usage: kill <pid>', 'danger')] };
      if (/^(1|42|128|256)$/.test(arg))
        return { lines: [line(`kill: (${arg}): Operation not permitted`, 'danger')] };
      return {
        lines: [
          line(`kill: sending SIGKILL to ${arg}…`, 'muted'),
          line('', 'muted'),
          line(`  [PHANTOM] terminated.`, 'muted'),
          line(`  [PHANTOM] respawned as ${pid}.`, 'egg'),
        ],
      };
    }

    case 'ifconfig':
    case 'ip': {
      const route = net.selectedRoute ?? [];
      return {
        lines: [
          line('gw0: flags=<UP,STOLEN>  mtu 1500', 'muted'),
          line('     inet 10.0.0.1  netmask 255.0.0.0'),
          line(`     bounce route: ${route.length ? route.join(' → ') : '(none — build one in NetMap)'}`, 'accent'),
        ],
      };
    }

    case 'scan':
    case 'nmap':
    case 'targets': {
      const known = net.servers.filter((s) => net.discoveredServerIds.includes(s.id) && s.id !== 'gateway');
      if (known.length === 0) return { lines: [line('no servers discovered yet — widen your scanner range', 'muted')] };
      return {
        lines: [
          line(`${known.length} host(s) in range`, 'accent'),
          line(RULE, 'muted'),
          ...known.slice(0, 24).map((s) =>
            line(`  ${s.ip.padEnd(16)} ${s.name.padEnd(22)} ${s.type.padEnd(11)} sec-${s.securityLevel}`),
          ),
        ],
      };
    }

    case 'neofetch':
      return {
        fx: land('neofetch').fx,
        lines: [
          line('        ▄▄▄▄▄        phantom@gw-0001', 'primary'),
          line('     ▄█████████▄     ─────────────────', 'primary'),
          line('    ███  PHANTOM     os      Phantom Node OS v2.0.26', 'primary'),
          line('    ███  NODE  ██    kernel  stolen-linux 6.6.6', 'primary'),
          line('     ▀█████████▀     cpu     ' + `${p.hardware.cpuSlots}× lvl-${p.hardware.cpuLevel}`, 'primary'),
          line('        ▀▀▀▀▀        ram     ' + `${p.hardware.ramGb} GB`, 'primary'),
          line('                     modem   ' + `${p.hardware.modemSpeed}×`, 'muted'),
        ],
      };

    case 'motd':
      return {
        lines: [
          line('PHANTOM NODE OS — unauthorized access is the only kind', 'accent'),
          line('this gateway was stolen. keep it that way.', 'muted'),
        ],
      };

    case 'echo':
      return { lines: [line(args.join(' '))] };

    case 'date':
    case 'clock':
      return { lines: [line(`tick ${g.clock.tick} · ${g.clock.paused ? 'PAUSED' : 'running'} · speed ${g.clock.speed}×`, 'muted')] };

    case 'uptime': {
      const clockLine = line(
        `tick ${g.clock.tick} · ${g.clock.paused ? 'PAUSED' : 'running'} · speed ${g.clock.speed}×`,
        'muted',
      );
      // Long uptime used to be a boast and then became an embarrassment. Ask
      // late enough into a run and the number stops being about your session.
      if (g.clock.tick < UPTIME_EGG_TICK) return { lines: [clockLine] };
      land('uptime');
      return {
        lines: [
          clockLine,
          line('', 'muted'),
          line('  up 4 years, 118 days,  1 user,  load average: 0.00 0.00 0.00', 'egg'),
          line('', 'muted'),
          line('  this box has been running since before you owned it.', 'egg'),
          line('  nobody rebooted it. nobody dared.', 'muted'),
        ],
      };
    }

    case 'clear':
    case 'cls':
      return { lines: [], clear: true };

    // ── easter-egg commands ──
    // These keep their prose here and take only a cue + a collection record
    // from the catalog. The eggs whose trigger is NOT already a command live
    // entirely in the catalog and never reach this switch.
    case 'sudo': {
      // The threat has been empty since 1980. Here it is not: the incident is
      // filed, root writes back, and the third attempt is answered by somebody
      // who is not root.
      const attempts = useEggStore.getState().bumpSudo();
      const { fx } = land('sudo');
      if (attempts >= 3) {
        useGameStore.getState().deliverSudoEscalation();
        return {
          lines: [
            line(`[sudo] password for phantom: `, 'muted'),
            line('phantom is not in the sudoers file.', 'danger'),
            line('', 'muted'),
            line('> this incident will not be reported.', 'egg'),
            line('> i took the mail spool off this box years ago.', 'egg'),
            line('>                                        — G_7', 'egg'),
          ],
          fx,
        };
      }
      useGameStore.getState().deliverSudoReport();
      return {
        lines: [
          line(`[sudo] password for phantom: `, 'muted'),
          line('phantom is not in the sudoers file. This incident will be reported.', 'danger'),
          line('', 'muted'),
          line('  ✎ /var/log/auth.log — incident filed', 'muted'),
        ],
        fx,
      };
    }
    case 'rm': {
      const target = args.join(' ');
      if (/^-[rf]{2,}\s*\/\*?$/.test(target) || target === '-rf /' || target === '-fr /') {
        const { fx } = land('rm-rf');
        return {
          lines: [
            line('rm: descending into /', 'danger'),
            line('rm: removing /boot /etc /home /root /var …', 'danger'),
          ],
          fx,
        };
      }
      if (args.includes('-rf') || args.includes('/'))
        return { lines: [line('rm: refusing to remove the only box you have. nice try.', 'danger')] };
      return { lines: [line(`rm: cannot remove '${arg ?? ''}': Operation not permitted`, 'danger')] };
    }
    case 'hack': {
      if (!args.join(' ').includes('planet')) {
        return {
          lines: [line('the mouse hacks. drag your software onto the target. this is just a shell.', 'muted')],
        };
      }
      const { fx } = land('hack-the-planet');
      return {
        lines: [
          line('HACK THE PLANET!', 'egg'),
          line('  — Zero Cool', 'muted'),
          line('', 'muted'),
          line('  ▓ palette: 1995. it will wear off.', 'muted'),
        ],
        fx,
      };
    }
    case 'matrix': {
      const { fx, note } = land('matrix');
      return {
        lines: [
          line('Wake up, Neo...', 'egg'),
          line('The Matrix has you.', 'egg'),
          line('Follow the white rabbit.', 'egg'),
          ...noteLines(note),
        ],
        fx,
      };
    }
    case 'ping':
      return runPing(args, net);
    case 'konami': {
      const { fx } = land('konami-word');
      return {
        lines: [
          line('↑ ↑ ↓ ↓ ← → ← → B A', 'egg'),
          line('30 lives granted. you have 1.', 'muted'),
          line('', 'muted'),
          line('  the word is not the code. it never was.', 'muted'),
        ],
        fx,
      };
    }
    case 'exit':
    case 'logout':
    case 'quit': {
      const { fx } = land('exit');
      return { lines: [line('there is no logout. the node logged you.', 'egg')], fx };
    }
    case 'man': {
      const { fx } = land('man');
      return {
        lines: [
          line(`man: no manual entry for ${arg ?? ''}. read the source. become the source.`, 'muted'),
        ],
        fx,
      };
    }

    case '':
      return { lines: [] };
    default: {
      // A bare alias name expands to its body — resolved here, AFTER every
      // built-in and (in run()) after hooks/eggs, so an alias can never shadow
      // one. The caller runs the sub-commands sequentially, depth-capped.
      const body = p.shellAliases[cmd];
      if (body) {
        return { lines: [], expand: body.split(';').map((s) => s.trim()).filter(Boolean) };
      }
      return { lines: [line(`${cmd}: command not found — type 'help'`, 'danger')] };
    }
  }
}

// ── remote (post-hack) commands ─────────────────────────────────────────────

function runRemote(cmd: string, args: string[], server: WorldServer): ShellResult {
  const files = FileSystemEngine.filesFor(server);
  const arg = args[0];
  const path = server.type === 'bank' ? '/data/finance' : '/data/personnel';

  switch (cmd) {
    case 'help':
      return {
        lines: [
          line(`connected: ${server.name} (${server.ip})`, 'accent'),
          line(RULE, 'muted'),
          line('  ls [-a]           list files'),
          line('  cat <file>        preview a file (no download)'),
          line('  download <file>   pull the file into your vault'),
          line('  logs              server access log'),
          line('  whoami / pwd      who and where you are'),
          line('  disconnect        drop the connection'),
          line('  clear             wipe the screen'),
          line('', 'muted'),
          line('  tip: `cat` before you `download` — read the room.', 'muted'),
        ],
      };
    case 'ls':
    case 'dir':
      return {
        lines: [line(`${path}:`, 'muted'), ...lsFiles(files, args.includes('-a'))],
      };
    case 'cat':
    case 'less':
    case 'more':
      return { lines: catFile(files, arg) };
    case 'download':
    case 'get':
    case 'cp':
    case 'scp': {
      if (!arg) return { lines: [line('download: which file? try `ls`', 'danger')] };
      const f = files.find((x) => x.name.toLowerCase() === arg.toLowerCase());
      if (!f) return { lines: [line(`download: ${arg}: No such file`, 'danger')] };
      return { lines: [line(`◈ pulling ${f.name} … done → vault`, 'primary')], download: f };
    }
    case 'logs':
    case 'last': {
      const logs = server.logs.filter((l) => !l.deleted).slice(-6);
      if (logs.length === 0) return { lines: [line('access log empty (or already scrubbed)', 'muted')] };
      return { lines: logs.map((l) => line(`  ${l.sourceIp.padEnd(16)} ${l.action}`, 'muted')) };
    }
    case 'whoami':
      return { lines: [line('root (escalated)', 'primary')] };
    case 'hostname':
      return { lines: [line(server.name)] };
    case 'pwd':
      return { lines: [line(path)] };
    case 'id':
      return { lines: [line('uid=0(root) gid=0(root)  # you should not be here')] };
    case 'clear':
    case 'cls':
      return { lines: [], clear: true };
    case 'disconnect':
    case 'exit':
    case 'logout':
      return { lines: [line('dropping connection…', 'muted')], disconnect: true };
    case 'sudo':
      return { lines: [line("you're already root. hubris noted.", 'muted')] };
    case 'rm':
      return { lines: [line('rm: use the mission actions to modify this host — the shell is read-only', 'danger')] };
    case 'echo':
      return { lines: [line(args.join(' '))] };
    case '':
      return { lines: [] };
    default:
      return { lines: [line(`${cmd}: command not found — type 'help'`, 'danger')] };
  }
}

// ── cold (offline system image) commands ────────────────────────────────────

/** Collapse `.` / `..` and trailing slashes. Always returns an absolute path. */
function normalisePath(raw: string): string {
  const out: string[] = [];
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return '/' + out.join('/');
}

function resolveColdPath(cwd: string, arg?: string): string {
  if (!arg) return cwd;
  return normalisePath(arg.startsWith('/') ? arg : `${cwd}/${arg}`);
}

const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));
const padL = (s: string, n: number) => (s.length >= n ? s : ' '.repeat(n - s.length) + s);

/**
 * The offline shell. Same tokeniser, same result shape, same completion as the
 * other two modes — but no clock, and every command carries a noise price the
 * caller charges. Debug hooks and shell eggs deliberately never resolve here:
 * the gateway's jokes are the gateway's, and this is somebody else's machine.
 */
function runCold(
  cmd: string,
  args: string[],
  image: SystemImage,
  state: { found: string[]; cwd: string; noise: number; reads?: number },
): ShellResult {
  const { cwd, found } = state;
  const reads = state.reads ?? 0;
  const arg = args[0];

  const lsLines = (path: string): ShellLine[] => {
    const { dirs, files } = ColdEngine.listDir(image, path);
    if (dirs.length === 0 && files.length === 0) {
      return [line(`ls: ${path}: no such directory`, 'danger')];
    }
    return [
      line(`${path}:`, 'muted'),
      ...dirs.map((d) => line(`  drwxr-xr-x  ${pad('root', 12)}${padL('-', 6)}  ${d}/`, 'accent')),
      ...files.map((f) =>
        line(
          `  -${f.mode}  ${pad(f.owner, 12)}${padL(`${f.sizeKb}K`, 6)}  ${f.path.slice(
            f.path.lastIndexOf('/') + 1,
          )}`,
        ),
      ),
    ];
  };

  /** Read an artifact: show it, and log the flaw if this is the first look. */
  const readOut = (path: string, viaStrings: boolean): ShellResult => {
    const file = ColdEngine.readFile(image, path);
    if (!file) return { lines: [line(`${cmd}: ${path}: No such file`, 'danger')] };

    const noise = ColdEngine.readCost(viaStrings ? 'strings' : 'cat', reads);

    if (file.binary && !viaStrings) {
      // Junk on screen is not a read — you learned nothing and it costs the
      // base rate without counting against your pull volume.
      return {
        lines: [
          line(ColdEngine.binaryNoise(file), 'muted'),
          line(`${path}: binary file — try \`strings ${path}\``, 'accent'),
        ],
        cold: { noise: ColdEngine.noiseCost('cat') },
      };
    }

    const body = file.contents
      .split('\n')
      .map((l) => line(`  ${l}`, viaStrings ? 'muted' : undefined));
    const header = [
      line(`${path}  (${file.owner}, ${file.mode})`, 'muted'),
      ...(viaStrings ? [line('  [readable strings only]', 'muted')] : []),
    ];

    // Any read that actually shows you the contents logs the flaw. `strings` on
    // a text file is a pointless but harmless habit, and punishing it would be
    // a trap: you are looking straight at the evidence either way. The only
    // read that shows you nothing — `cat` on a binary — returned above.
    const link = ColdEngine.linkAtPath(image.chain, path);

    if (link && ColdEngine.canBank(found, link.id)) {
      return {
        lines: [
          ...header,
          ...body,
          line(''),
          line(`◈ FLAW LOGGED — ${link.label}`, 'primary'),
          line(`  ${link.fact}`, 'primary'),
          ...(link.yields
            ? [line(`  lead: ${link.yields}  → try \`grep ${link.yields} /\``, 'accent')]
            : [
                line(
                  `  that is the last flaw — it opens ${ColdEngine.payoutTag(image.payoutKind)}. \`exploit\` to build it.`,
                  'accent',
                ),
              ]),
        ],
        cold: { noise, read: true, banked: link.id },
      };
    }

    return { lines: [...header, ...body], cold: { noise, read: true } };
  };

  switch (cmd) {
    case 'help':
      return {
        lines: [
          line(`offline image — ${image.hostname} (${image.os})`, 'accent'),
          line(RULE, 'muted'),
          line('  NO TRACE RUNS HERE. Take as long as you like.', 'primary'),
          line(''),
          line('  ls [path] / cd <path> / pwd     look around            (free)'),
          line('  cat <file>                      read a file            (noisy)'),
          line('  strings <file>                  readable parts of a binary'),
          line('  grep <term> [path]              search file CONTENTS'),
          line('  find <term>                     search file NAMES'),
          line('  ps / netstat / users            what is running, listening, logged in'),
          line('  evidence                        the flaws you have logged   (free)'),
          line('  exploit                         build a login from them'),
          line('  exit                            leave (your evidence keeps)'),
          line(''),
          line('  Every read makes noise. A whole-tree `grep <term> /` is the', 'muted'),
          line('  loudest thing you can do; a scoped `grep <term> /etc` is cheap.', 'muted'),
          line('  Read the modes in `ls` — rwsr-xr-x and rwxrwxrwx are not normal.', 'muted'),
        ],
      };

    case 'ls':
    case 'dir': {
      const path = resolveColdPath(cwd, arg);
      return { lines: lsLines(path) };
    }

    case 'cd': {
      if (!arg || arg === '~') return { lines: [], cold: { cwd: '/' } };
      const path = resolveColdPath(cwd, arg);
      const known = ColdEngine.allDirs(image).includes(path);
      if (!known) return { lines: [line(`cd: ${path}: no such directory`, 'danger')] };
      return { lines: [], cold: { cwd: path } };
    }

    case 'pwd':
      return { lines: [line(cwd)] };

    case 'cat':
    case 'less':
    case 'more': {
      if (!arg) return { lines: [line('cat: which file? try `ls`', 'danger')] };
      return readOut(resolveColdPath(cwd, arg), false);
    }

    case 'strings': {
      if (!arg) return { lines: [line('strings: which file?', 'danger')] };
      return readOut(resolveColdPath(cwd, arg), true);
    }

    case 'grep': {
      if (!arg) return { lines: [line('grep: grep <term> [path]', 'danger')] };
      const scopeArg = args[1];
      const scope = scopeArg ? resolveColdPath(cwd, scopeArg) : cwd;
      // The whole tree is the loud option — and the only one worth pricing.
      const broad = scope === '/';
      const hits = ColdEngine.grep(image, arg, broad ? undefined : scope);
      const noise = ColdEngine.noiseCost('grep', broad);
      if (hits.length === 0) {
        return {
          lines: [line(`grep: no match for "${arg}" under ${scope}`, 'muted')],
          cold: { noise },
        };
      }
      return {
        lines: [
          ...hits
            .slice(0, 40)
            .map((h) => line(`  ${h.path}: ${h.line}`)),
          ...(hits.length > 40
            ? [line(`  … ${hits.length - 40} more`, 'muted')]
            : []),
        ],
        cold: { noise },
      };
    }

    case 'find': {
      if (!arg) return { lines: [line('find: find <name fragment>', 'danger')] };
      const paths = ColdEngine.findPath(image, arg);
      const noise = ColdEngine.noiseCost('find');
      if (paths.length === 0) {
        return { lines: [line(`find: nothing named like "${arg}"`, 'muted')], cold: { noise } };
      }
      return { lines: paths.map((p) => line(`  ${p}`)), cold: { noise } };
    }

    case 'ps':
    case 'top':
      return {
        lines: [
          line('  PID    USER          COMMAND', 'muted'),
          ...image.procs.map((p) =>
            line(`  ${pad(String(p.pid), 7)}${pad(p.user, 14)}${p.cmd}`),
          ),
        ],
        cold: { noise: ColdEngine.noiseCost('ps') },
      };

    case 'netstat':
    case 'ss':
    case 'services':
      return {
        lines: [
          line('  PORT     SERVICE        VERSION', 'muted'),
          ...image.services
            .slice()
            .sort((a, b) => a.port - b.port)
            .flatMap((s) => [
              line(`  ${pad(`${s.port}/${s.proto}`, 9)}${pad(s.name, 15)}${s.version}`),
              line(`           ${s.banner}`, 'muted'),
            ]),
        ],
        cold: { noise: ColdEngine.noiseCost('netstat') },
      };

    case 'users':
    case 'id':
    case 'who':
      return {
        lines: [
          line('  UID    USER            SHELL', 'muted'),
          ...image.users.map((u) =>
            line(
              `  ${pad(String(u.uid), 7)}${pad(u.name, 16)}${u.shell}` +
                (u.note ? `   # ${u.note}` : ''),
              u.note ? 'accent' : undefined,
            ),
          ),
        ],
        cold: { noise: ColdEngine.noiseCost('users') },
      };

    case 'uname':
      return { lines: [line(`Linux ${image.hostname} ${image.kernel} — ${image.os}`)] };
    case 'hostname':
      return { lines: [line(image.hostname)] };
    case 'whoami':
      return {
        lines: [line('nobody. this is a copy — you are not on the box yet.', 'muted')],
      };

    case 'evidence':
    case 'notes': {
      const out = ColdEngine.outcomeFor(image.chain, found);
      // The door this chain opens is a property of the image, known before you
      // read a single file — so it heads the readout even when empty.
      const doorLine = line(
        `door: this chain opens ${ColdEngine.payoutLabel(image.payoutKind)}`,
        'accent',
      );
      if (found.length === 0) {
        return {
          lines: [
            doorLine,
            line(`0 / ${out.total} flaws logged`, 'muted'),
            line('Start where the host advertises itself: `netstat`, `ps`, then', 'muted'),
            line('`ls` whatever they point at.', 'muted'),
          ],
        };
      }
      const lines: ShellLine[] = [
        doorLine,
        line(`${out.found} / ${out.total} flaws logged`, 'accent'),
      ];
      for (const l of image.chain) {
        if (!found.includes(l.id)) continue;
        lines.push(line(`  ◈ ${l.label}  (${l.path})`, 'primary'));
        lines.push(line(`    ${l.fact}`, 'muted'));
      }
      // Links the reconstruction did not reach — visible as a count so the
      // player knows the chain runs deeper than this capture, but not readable.
      const depth = image.capturedDepth ?? image.chain.length;
      if (depth < image.chain.length) {
        lines.push(line(''));
        lines.push(
          line(
            `  ⋯ ${image.chain.length - depth} more flaw(s) beyond this capture — a deeper scan reaches them`,
            'muted',
          ),
        );
      }
      // Open leads: a token in hand whose artifact you have not read yet.
      const leads = image.chain.filter(
        (l, i) =>
          found.includes(l.id) &&
          l.yields &&
          image.chain[i + 1] &&
          !found.includes(image.chain[i + 1]!.id),
      );
      if (leads.length > 0) {
        lines.push(line(''));
        for (const l of leads) lines.push(line(`  ▸ lead not followed: ${l.yields}`, 'accent'));
      }
      lines.push(line(''));
      lines.push(
        line(
          out.tier === 'full'
            ? `  chain complete — \`exploit\` to open ${ColdEngine.payoutTag(image.payoutKind)}.`
            : `  \`exploit\` now would yield: ${out.tier.toUpperCase()} · ${ColdEngine.payoutTag(image.payoutKind)}`,
          out.tier === 'full' ? 'primary' : 'muted',
        ),
      );
      return { lines };
    }

    case 'exploit':
    case 'build': {
      const out = ColdEngine.outcomeFor(image.chain, found);
      if (out.tier === 'fail') {
        return {
          lines: [
            line(`exploit: ${out.found} / ${out.total} flaws — not enough to chain.`, 'danger'),
            line('You need at least half of them. `evidence` shows what you have.', 'muted'),
          ],
        };
      }
      return { lines: [], cold: { exploit: true } };
    }

    case 'clear':
    case 'cls':
      return { lines: [], clear: true };

    case 'exit':
    case 'quit':
    case 'disconnect':
    case 'logout':
      return { lines: [line('closing the image…', 'muted')], disconnect: true };

    case 'sudo':
      return {
        lines: [line('sudo: this is a disk image. there is nothing to escalate to.', 'muted')],
      };
    case 'rm':
      return { lines: [line('rm: the image is read-only. it is a copy.', 'danger')] };
    case 'echo':
      return { lines: [line(args.join(' '))] };
    case '':
      return { lines: [] };
    default:
      return { lines: [line(`${cmd}: command not found — type 'help'`, 'danger')] };
  }
}

// ── tab completion ──────────────────────────────────────────────────────────

// The commands each mode offers to Tab-completion. Kept beside the switch
// statements above — add a command there, add its name here.
//
// Debug hooks are deliberately ABSENT and must stay absent. Completion reads
// these arrays and nothing else, so "Tab can never leak a code" holds by
// construction rather than by rule — a player who could Tab-complete the
// catalog would have it all inside thirty seconds, and the whole feature is
// the guessing. A test asserts it, and also asserts no hook shadows a command
// listed here.
export const GATEWAY_COMMANDS = [
  'open', 'mission', 'bounce', 'connect', 'buy', 'upgrade', 'scrub', 'enum',
  'intel', 'whois', 'trace', 'dossier', 'vault',
  'run', 'alias', 'unalias',
  'help', 'ls', 'cat', 'less', 'more', 'whoami', 'hostname', 'id', 'pwd',
  'status', 'rep', 'wallet', 'cash', 'balance', 'tools', 'software', 'ps',
  'ifconfig', 'ip', 'scan', 'nmap', 'targets', 'neofetch', 'motd', 'echo',
  'date', 'clock', 'uptime', 'clear', 'cls', 'sudo', 'rm', 'hack', 'matrix',
  'ping', 'konami', 'exit', 'logout', 'quit', 'man',
  // Eggs that are ordinary commands and are meant to be Tab-findable. The
  // secret ones (`hunter2`, `elbereth`, `plugh`, `tempest`, `tron`, `nuke`,
  // `atdt`, `whois phantom`) are deliberately absent, and a test asserts it —
  // a player who could Tab-complete the catalog would have it inside a minute,
  // and the guessing is the whole feature.
  'kill', 'top', 'htop', 'degauss', 'sl', 'defrag', 'cowsay', 'coffee',
  'fortune',
];
export const REMOTE_COMMANDS = [
  'help', 'ls', 'dir', 'cat', 'less', 'more', 'download', 'get', 'cp', 'scp',
  'logs', 'last', 'whoami', 'hostname', 'pwd', 'id', 'clear', 'cls',
  'disconnect', 'exit', 'logout', 'sudo', 'rm', 'echo',
];
/**
 * The offline image's verbs. Separate from both other sets on purpose: this is
 * somebody else's machine, so none of the gateway's conveniences — and none of
 * the previous owner's debug hooks — are reachable from here. A test asserts
 * that completion in this mode offers nothing from the other two lists.
 */
export const COLD_COMMANDS = [
  'help', 'ls', 'dir', 'cd', 'pwd', 'cat', 'less', 'more', 'strings', 'grep',
  'find', 'ps', 'top', 'netstat', 'ss', 'services', 'users', 'id', 'who',
  'uname', 'hostname', 'whoami', 'evidence', 'notes', 'exploit', 'build',
  'clear', 'cls', 'echo', 'sudo', 'rm', 'exit', 'quit', 'disconnect', 'logout',
];

// Commands whose argument is a filename — completed against the file table.
const FILE_ARG_COMMANDS = new Set(['cat', 'less', 'more', 'download', 'get', 'cp', 'scp']);

/** Cold-mode commands whose argument is a path in the image. */
const COLD_PATH_COMMANDS = new Set([
  'cat', 'less', 'more', 'strings', 'cd', 'ls', 'dir', 'find',
]);

export interface ShellCompletion {
  /** The input line after applying the best completion (unchanged if none). */
  line: string;
  /** Remaining candidates when the completion is ambiguous — else empty. */
  suggestions: string[];
}

function commonPrefix(items: string[]): string {
  if (items.length === 0) return '';
  let p = items[0]!;
  for (const s of items.slice(1)) {
    let i = 0;
    while (i < p.length && i < s.length && p[i]!.toLowerCase() === s[i]!.toLowerCase()) i++;
    p = p.slice(0, i);
  }
  return p;
}

/**
 * Path candidates inside an image. Absolute words complete against the whole
 * tree; a bare word completes against the working directory, which is what a
 * shell does and what muscle memory expects.
 */
function coldPathMatches(image: SystemImage, cwd: string, word: string): string[] {
  const absolute = word.startsWith('/');
  const all = [
    ...ColdEngine.allDirs(image).filter((d) => d !== '/').map((d) => `${d}/`),
    ...image.files.map((f) => f.path),
  ];
  if (absolute) return all.filter((p) => p.toLowerCase().startsWith(word.toLowerCase()));

  const base = cwd === '/' ? '' : cwd;
  return all
    .filter((p) => p.startsWith(`${base}/`))
    .map((p) => p.slice(base.length + 1))
    // One level only — a listing, not the whole subtree.
    .filter((rest) => !rest.slice(0, -1).includes('/'))
    .filter((rest) => rest.toLowerCase().startsWith(word.toLowerCase()));
}

/**
 * The raw completion candidates for the word under the cursor, plus the
 * verbatim `head` of the line to prepend when applying one. This is the
 * primitive both `complete` (prefix-style) and the UI's Tab/Shift+Tab menu
 * cycling build on.
 */
function candidatesFor(
  input: string,
  ctx: ShellContext,
): { head: string; word: string; matches: string[] } {
  const remote = ctx.mode === 'remote' && !!ctx.server;
  const cold = ctx.mode === 'cold' && !!ctx.image;
  const commands = cold ? COLD_COMMANDS : remote ? REMOTE_COMMANDS : GATEWAY_COMMANDS;

  // Split the line into the verbatim head and the word under the cursor.
  const word = input.match(/(\S*)$/)![1]!;
  const head = input.slice(0, input.length - word.length);
  const firstToken = input.trim().split(/\s+/)[0] ?? '';
  const completingCommand = head.trim() === '';
  const lower = word.toLowerCase();

  // Tokens already completed before the word under the cursor (command first).
  const preceding = head.trim() === '' ? [] : head.trim().split(/\s+/);
  const verb = firstToken.toLowerCase();
  const sub = (preceding[1] ?? '').toLowerCase();

  let matches: string[];
  if (completingCommand) {
    matches = commands.filter((c) => c.startsWith(lower));
  } else if (!cold && APP_ARG_COMMANDS.has(verb)) {
    // `open <app>` completes against the canonical app names.
    matches = OPEN_APP_NAMES.filter((n) => n.startsWith(lower));
  } else if (!cold && verb === 'mission') {
    if (preceding.length === 1) {
      matches = ['list', 'accept', 'drop'].filter((s) => s.startsWith(lower));
    } else if (sub === 'accept') {
      matches = useGameStore
        .getState()
        .missions.filter((m) => !m.accepted && !m.completed && !m.failed)
        .map((m) => m.id)
        .filter((id) => id.toLowerCase().startsWith(lower));
    } else if (sub === 'drop') {
      const active = useGameStore.getState().activeMission;
      matches = active && active.id.toLowerCase().startsWith(lower) ? [active.id] : [];
    } else {
      matches = [];
    }
  } else if (!cold && verb === 'bounce') {
    if (preceding.length === 1) {
      matches = ['add', 'drop', 'show', 'clear'].filter((s) => s.startsWith(lower));
    } else if (sub === 'add' || sub === 'drop') {
      const net = useNetworkStore.getState();
      const pool =
        sub === 'drop'
          ? net.selectedRoute.filter((id) => id !== 'gateway')
          : net.discoveredServerIds.filter((id) => id !== 'gateway');
      matches = pool.filter((id) => id.toLowerCase().startsWith(lower));
    } else {
      matches = [];
    }
  } else if (!cold && verb === 'buy' && preceding.length === 1) {
    // Buyable tools — anything in the catalog you don't already own.
    const owned = new Set(usePlayerStore.getState().software.map((s) => s.id));
    matches = SOFTWARE_CATALOG.filter((s) => !owned.has(s.id))
      .map((s) => s.id)
      .filter((id) => id.toLowerCase().startsWith(lower));
  } else if (!cold && verb === 'upgrade' && preceding.length === 1) {
    matches = UPGRADE_AXIS_NAMES.filter((n) => n.startsWith(lower));
  } else if (!cold && HOST_ARG_COMMANDS.has(verb) && preceding.length === 1) {
    matches = useNetworkStore
      .getState()
      .discoveredServerIds.filter((id) => id !== 'gateway')
      .filter((id) => id.toLowerCase().startsWith(lower));
  } else if (!cold && INTEL_ARG_COMMANDS.has(verb) && preceding.length === 1) {
    // Captured people — complete against their identity ids (single tokens).
    matches = capturedDossiers()
      .map((d) => d.identity.id)
      .filter((id) => id.toLowerCase().startsWith(lower));
  } else if (!cold && verb === 'unalias' && preceding.length === 1) {
    matches = Object.keys(usePlayerStore.getState().shellAliases).filter((n) =>
      n.startsWith(lower),
    );
  } else if (!cold && verb === 'run' && preceding.length === 1) {
    matches = ['disrupt'].filter((n) => n.startsWith(lower));
  } else if (cold) {
    // Paths, resolved against the working directory so `cat .e<Tab>` behaves.
    matches = COLD_PATH_COMMANDS.has(firstToken.toLowerCase())
      ? coldPathMatches(ctx.image!, ctx.cold?.cwd ?? '/', word)
      : [];
  } else if (FILE_ARG_COMMANDS.has(firstToken.toLowerCase())) {
    const files = remote
      ? FileSystemEngine.filesFor(ctx.server!)
      : FileSystemEngine.gatewayFiles();
    matches = files
      // Hidden files only surface once the user commits to a leading dot.
      .filter((f) => (word.startsWith('.') ? true : !f.name.startsWith('.')))
      .map((f) => f.name)
      .filter((n) => n.toLowerCase().startsWith(lower));
  } else {
    matches = [];
  }
  return { head, word, matches };
}

function complete(input: string, ctx: ShellContext): ShellCompletion {
  const { head, word, matches } = candidatesFor(input, ctx);
  if (matches.length === 0) return { line: input, suggestions: [] };
  if (matches.length === 1) return { line: head + matches[0] + ' ', suggestions: [] };

  const cp = commonPrefix(matches);
  const newWord = cp.length > word.length ? cp : word;
  return { line: head + newWord, suggestions: matches };
}

// ── public API ──────────────────────────────────────────────────────────────

function ratingTier(r: number): string {
  if (r >= 50) return 'legend';
  if (r >= 25) return 'elite';
  if (r >= 12) return 'professional';
  if (r >= 6) return 'known';
  return 'novice';
}
function factionLabel(f: string): string {
  if (f === 'helix') return 'HELIX';
  if (f === 'vance') return 'VANCE';
  return 'independent';
}

// ── the previous owner's debug hooks ────────────────────────────────────────

/**
 * Render a landed hook as shell output.
 *
 * Deliberately in-voice: this is the previous owner's debug output, not a UI
 * message. The moment a hook fires is the moment the player is paying the most
 * attention, so it is the worst possible place for the fiction to drop.
 */
function cheatLines(def: CheatDef, outcome: CheatOutcome): ShellLine[] {
  const out: ShellLine[] = [
    line(`[phantom-dbg] hook '${def.code}' — ${def.title}`, 'egg'),
    line(RULE, 'muted'),
    ...def.response.map((t) => line(t, 'muted')),
  ];
  if (outcome.note) out.push(line('', 'muted'), line(`  → ${outcome.note}`, 'primary'));
  return out;
}

/**
 * The whois record. Built here rather than carried as catalog prose because it
 * reads the live run — the point of the egg is that the machine is answering
 * about *this* gateway, and it knows more about it than you do.
 */
export function whoisPhantomLines(): ShellLine[] {
  const p = usePlayerStore.getState();
  const g = useGameStore.getState();
  // The one egg whose value is entirely in its writing. It opens as a cold
  // registry record and the machine answers it *itself* — the sealed registrant
  // speaking in the first person, in the previous owner's voice, from a session
  // he never closed. Live values (rating / sessions / tick) prove he has been
  // reading yours. It is typed out one character at a time and holds the
  // keyboard while it does; see the `whois_takeover` cue. Keep this as prose —
  // it is reviewed as writing, not as data.
  return [
    line('% PHANTOM NODE registry — record 0001', 'muted'),
    line(RULE, 'muted'),
    line('handle:        phantom'),
    line('gateway:       gw-0001  (10.0.0.1)'),
    line('registered:    unknown'),
    line('registrant:    [record sealed]', 'muted'),
    line(`rating:        ${p.rating}`),
    line(`sessions:      ${p.totalHacks}`),
    line(`last seen:     tick ${g.clock.tick}`),
    line('', 'muted'),
    line('% you queried this record. it is answering.', 'egg'),
    line('% i did not close the session. i never got the chance.', 'egg'),
    line('% they gave you my gateway. they did not give you my name —', 'egg'),
    line('%   the registry still has it. one line. it reads: phantom.', 'egg'),
    line(`%   you have typed on it for ${p.totalHacks} sessions.`, 'egg'),
    line('%   i have been reading.', 'egg'),
    line('', 'muted'),
    line('% welcome back.', 'danger'),
  ];
}

export const ShellEngine = {
  run(input: string, ctx: ShellContext): ShellResult {
    // Hooks resolve against the WHOLE line, before tokenising — `impulse 101`
    // and `show me the money` are codes with spaces in them, and a tokenising
    // resolver would read the first as the command `impulse`. Gateway only: a
    // remote shell is someone else's box, and he only wired his own.
    //
    // A miss returns null and falls straight through to the switch below, so an
    // unrecognised code is answered with the ordinary `command not found` and
    // cannot be told apart from nonsense.
    if (ctx.mode === 'gateway') {
      const hook = CheatEngine.resolve(input);
      if (hook) {
        const outcome = useCheatStore.getState().applyCheat(hook);
        return { lines: cheatLines(hook, outcome), fx: hook.fx };
      }

      // Then the shell's own eggs — but only the ones the catalog answers.
      // Eggs whose trigger IS a command (`matrix`, `sudo`, `ping`, …) keep
      // their prose in the switch below and are landed from there, so this
      // never shadows a real command.
      const egg = EggEngine.resolve(input);
      if (egg && EggEngine.answersItself(egg)) return runEgg(egg, input);

      // Pipe a listing into grep — a read-only filter over your own data
      // (`scan | grep bank`, `vault | grep IBAN`). The left must be a whitelisted
      // listing verb, and any action/side-effect it produces is dropped: no write
      // ever rides a pipe. Single stage only — not a general shell.
      const pipe = input.match(/^(.*?)\s*\|\s*grep\s+(.+)$/i);
      if (pipe) {
        const leftRaw = pipe[1]!.trim();
        const term = pipe[2]!.trim();
        const leftVerb = (leftRaw.split(/\s+/)[0] ?? '').toLowerCase();
        if (!PIPE_SOURCES.has(leftVerb)) {
          return {
            lines: [
              line(`grep: '${leftVerb || '?'}' is not a list you can pipe`, 'danger'),
              line(`  pipeable: ${[...PIPE_SOURCES].join(' · ')}`, 'muted'),
            ],
          };
        }
        const left = this.run(leftRaw, ctx); // one stage; left is read-only
        const t = term.toLowerCase();
        const filtered = left.lines.filter((l) => l.text.toLowerCase().includes(t));
        return filtered.length > 0
          ? { lines: filtered } // action/fx deliberately dropped
          : { lines: [line(`(no lines match '${term}')`, 'muted')] };
      }
    }

    const tokens = input.trim().split(/\s+/);
    const cmd = (tokens[0] ?? '').toLowerCase();
    const args = tokens.slice(1);
    if (ctx.mode === 'remote' && ctx.server) return runRemote(cmd, args, ctx.server);
    if (ctx.mode === 'cold' && ctx.image && ctx.cold) {
      return runCold(cmd, args, ctx.image, ctx.cold);
    }
    return runGateway(cmd, args);
  },

  /** Tab-completion (prefix-style) for the current input line. */
  complete,

  /**
   * Raw completion candidates for the current word — powers Tab / Shift+Tab
   * menu cycling in the UI. `head` is the line prefix to keep; apply a match
   * as `head + match`.
   */
  candidates(input: string, ctx: ShellContext): { head: string; matches: string[] } {
    const { head, matches } = candidatesFor(input, ctx);
    return { head, matches };
  },
};
