import type { WorldServer } from '../types/network';
import type { ServerFile } from '../types/filesystem';
import type { CheatDef, CheatOutcome } from '../types/cheat';
import type { FxCueId } from '../types/fx';
import type { ShellEggDef } from '../types/shellEgg';
import { FileSystemEngine } from './FileSystemEngine';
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

export interface ShellResult {
  lines: ShellLine[];
  /** Wipe the scrollback. */
  clear?: boolean;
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
}

export type ShellMode = 'gateway' | 'remote';

export interface ShellContext {
  mode: ShellMode;
  /** Present in remote mode — the box you're logged into. */
  server?: WorldServer | null;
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
      // The lines come back normally; the `typewriter` cue is what makes the
      // Terminal render them one character at a time instead of dumping them.
      // If the cue is refused (reduced motion, screen effects off), the record
      // simply prints — the content is never the thing that degrades.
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
          line('  help              this list'),
          line('  ls [-a]           list gateway files'),
          line('  cat <file>        read a file'),
          line('  whoami            current identity'),
          line('  status            rep, faction, tier'),
          line('  wallet            credits + portfolio'),
          line('  tools             installed software'),
          line('  ps                running processes'),
          line('  ifconfig          gateway interface + bounce route'),
          line('  scan              known servers on the map'),
          line('  neofetch          system spec'),
          line('  clear             wipe the screen'),
          line('  motd              message of the day'),
          line('', 'muted'),
          line('  the mouse does everything the console does. this is', 'muted'),
          line('  here for the ones who like to type. try `sudo`.', 'muted'),
        ],
      };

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
    case 'software':
      return {
        lines: [
          line('installed software', 'accent'),
          line(RULE, 'muted'),
          ...p.software.map((s) =>
            line(`  ${(s.name + ' v' + s.version).padEnd(28)} [${s.category}]`),
          ),
        ],
      };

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
    case 'ping': {
      const host = arg ?? 'localhost';
      const { note } = land('ping');
      const echo = net.mapMark;
      return {
        // Terminal-scoped: the lines arrive one at a time, which is the whole
        // point of a ping. The rising latency is a build-up, and a build-up
        // that arrives all at once is just a paragraph.
        fx: 'ping_stream',
        lines: [
          line(`PING ${host} — 56 bytes`, 'muted'),
          line(`64 bytes from 10.0.0.1: icmp_seq=1 ttl=64  time=0.4ms`, 'muted'),
          line(`64 bytes from 10.0.0.1: icmp_seq=2 ttl=64  time=1.9ms`, 'muted'),
          line(`64 bytes from 10.0.0.1: icmp_seq=3 ttl=64  time=17.2ms`, 'muted'),
          line(`64 bytes from 10.0.0.1: icmp_seq=4 ttl=64  time=308.6ms`, 'muted'),
          line(
            `64 bytes from ${echo?.ip ?? '???.???.???.???'}: icmp_seq=5 ttl=0   time=0.0ms`,
            'egg',
          ),
          line('', 'muted'),
          line('a hop count of zero means it never travelled.', 'egg'),
          line('it was already here.', 'egg'),
          ...noteLines(note),
        ],
      };
    }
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
    default:
      return { lines: [line(`${cmd}: command not found — type 'help'`, 'danger')] };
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
// Commands whose argument is a filename — completed against the file table.
const FILE_ARG_COMMANDS = new Set(['cat', 'less', 'more', 'download', 'get', 'cp', 'scp']);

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
  const commands = remote ? REMOTE_COMMANDS : GATEWAY_COMMANDS;

  // Split the line into the verbatim head and the word under the cursor.
  const word = input.match(/(\S*)$/)![1]!;
  const head = input.slice(0, input.length - word.length);
  const firstToken = input.trim().split(/\s+/)[0] ?? '';
  const completingCommand = head.trim() === '';
  const lower = word.toLowerCase();

  let matches: string[];
  if (completingCommand) {
    matches = commands.filter((c) => c.startsWith(lower));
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
    line('% this record was not opened by you.', 'egg'),
    line('% the previous registrant never closed his session.', 'egg'),
    line('% he is listed as the current one.', 'egg'),
    line('', 'muted'),
    line('% you are the second name on a record that has one line for it.', 'muted'),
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
    if (ctx.mode !== 'remote') {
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
    }

    const tokens = input.trim().split(/\s+/);
    const cmd = (tokens[0] ?? '').toLowerCase();
    const args = tokens.slice(1);
    if (ctx.mode === 'remote' && ctx.server) return runRemote(cmd, args, ctx.server);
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
