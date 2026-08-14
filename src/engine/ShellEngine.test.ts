import { describe, it, expect } from 'vitest';
import { ShellEngine, GATEWAY_COMMANDS, APP_ALIASES } from './ShellEngine';
import { FileSystemEngine } from './FileSystemEngine';
import { CheatEngine } from './CheatEngine';
import { CHEATS } from '../data/cheats';
import { useNetworkStore } from '../store/networkStore';
import { usePlayerStore } from '../store/playerStore';
import { getPopulation } from './IdentityEngine';
import type { WorldServer } from '../types/network';
import type { AppType } from '../types/game';

const gateway = (l: string) => ShellEngine.run(l, { mode: 'gateway' });

function makeServer(over: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 'shell-target',
    name: 'Shell Target',
    ip: '10.9.9.9',
    type: 'corporate',
    sector: 'logistics',
    securityLevel: 2,
    proxies: 1,
    passwordStrength: 2,
    logs: [],
    x: 0,
    y: 0,
    owner: 'Acme',
    connections: [],
    hacked: false,
    owned: false,
    ...over,
  };
}

describe('ShellEngine — remote mode', () => {
  const server = makeServer();

  it('lists files with `ls`', () => {
    const res = ShellEngine.run('ls', { mode: 'remote', server });
    const names = FileSystemEngine.filesFor(server).map((f) => f.name);
    const text = res.lines.map((l) => l.text).join('\n');
    expect(names.some((n) => text.includes(n))).toBe(true);
  });

  it('`cat` prints a real file body', () => {
    const first = FileSystemEngine.filesFor(server)[0]!;
    const res = ShellEngine.run(`cat ${first.name}`, { mode: 'remote', server });
    expect(res.lines.length).toBeGreaterThan(0);
  });

  it('`cat` on a missing file reports an error', () => {
    const res = ShellEngine.run('cat nope.zzz', { mode: 'remote', server });
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('`download <file>` returns the chosen file to the caller', () => {
    const first = FileSystemEngine.filesFor(server)[0]!;
    const res = ShellEngine.run(`download ${first.name}`, { mode: 'remote', server });
    expect(res.download).toBeDefined();
    expect(res.download?.name).toBe(first.name);
  });

  it('`download` without an argument does not resolve a file', () => {
    const res = ShellEngine.run('download', { mode: 'remote', server });
    expect(res.download).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('`disconnect` signals the caller to leave', () => {
    const res = ShellEngine.run('disconnect', { mode: 'remote', server });
    expect(res.disconnect).toBe(true);
  });

  it('`clear` requests a scrollback wipe', () => {
    const res = ShellEngine.run('clear', { mode: 'remote', server });
    expect(res.clear).toBe(true);
  });

  it('unknown command reports command-not-found', () => {
    const res = ShellEngine.run('frobnicate', { mode: 'remote', server });
    expect(res.lines[0]?.text).toContain('command not found');
  });
});

describe('ShellEngine — tab completion', () => {
  const server = makeServer({ id: 'complete-target' });

  it('uniquely completes a command and appends a space', () => {
    // 'disc' → only 'disconnect' matches in remote mode.
    const res = ShellEngine.complete('disc', { mode: 'remote', server });
    expect(res.line).toBe('disconnect ');
    expect(res.suggestions).toHaveLength(0);
  });

  it('extends to the common prefix and lists ambiguous commands', () => {
    // gateway: 'c' → cat, cash, clear, cls, clock, konami? no. → common prefix 'c'
    const res = ShellEngine.complete('c', { mode: 'gateway' });
    expect(res.suggestions.length).toBeGreaterThan(1);
    expect(res.suggestions).toContain('cat');
    // line stays a valid prefix of every suggestion
    for (const s of res.suggestions) expect(s.startsWith(res.line)).toBe(true);
  });

  it('completes a filename argument after `cat`', () => {
    const first = FileSystemEngine.filesFor(server).find((f) => !f.name.startsWith('.'))!;
    const stem = first.name.slice(0, 4);
    const res = ShellEngine.complete(`cat ${stem}`, { mode: 'remote', server });
    // Either a unique completion (ends with the full name + space) or the
    // typed line is extended toward a real file — never left untouched.
    expect(res.line.startsWith('cat ')).toBe(true);
    expect(res.line.length).toBeGreaterThanOrEqual(`cat ${stem}`.length);
  });

  it('does not complete filenames for a non-file command', () => {
    const res = ShellEngine.complete('whoami x', { mode: 'gateway' });
    expect(res.line).toBe('whoami x');
    expect(res.suggestions).toHaveLength(0);
  });

  it('leaves the line untouched when nothing matches', () => {
    const res = ShellEngine.complete('zzz', { mode: 'gateway' });
    expect(res.line).toBe('zzz');
    expect(res.suggestions).toHaveLength(0);
  });

  it('hides dotfiles unless the word starts with a dot', () => {
    const withoutDot = ShellEngine.complete('cat ', { mode: 'gateway' });
    expect(withoutDot.suggestions.every((n) => !n.startsWith('.'))).toBe(true);
    const withDot = ShellEngine.complete('cat .', { mode: 'gateway' });
    expect(withDot.suggestions.some((n) => n.startsWith('.'))).toBe(true);
  });
});

describe('ShellEngine — candidates (menu cycling primitive)', () => {
  const server = makeServer({ id: 'candidates-target' });

  it('returns the head to keep and every raw match', () => {
    const { head, matches } = ShellEngine.candidates('c', { mode: 'gateway' });
    expect(head).toBe(''); // completing the command → nothing to keep
    expect(matches.length).toBeGreaterThan(1);
    // applying any match as head+match yields a runnable command line
    expect(matches).toContain('cat');
  });

  it('keeps the head when completing a file argument', () => {
    const { head, matches } = ShellEngine.candidates('cat ', { mode: 'remote', server });
    expect(head).toBe('cat ');
    expect(matches.length).toBeGreaterThan(0);
    // head + match reconstructs a valid command
    expect(`${head}${matches[0]}`.startsWith('cat ')).toBe(true);
  });

  it('returns no matches for an unknown stem', () => {
    const { matches } = ShellEngine.candidates('zzzz', { mode: 'gateway' });
    expect(matches).toHaveLength(0);
  });
});

describe('ShellEngine — action intents (#208): open <app>', () => {
  it('returns an openApp action for a valid app name + a confirmation line', () => {
    const res = ShellEngine.run('open netmap', { mode: 'gateway' });
    expect(res.action).toEqual({ kind: 'openApp', app: 'netmap' });
    expect(res.lines[0]?.tone).toBe('primary');
  });

  it('resolves app-name synonyms to the right AppType', () => {
    expect(ShellEngine.run('open contracts', { mode: 'gateway' }).action).toEqual({
      kind: 'openApp',
      app: 'missions',
    });
    // "market" is the Market Terminal (stocks); "store" is the Darknet Market.
    expect(ShellEngine.run('open market', { mode: 'gateway' }).action).toEqual({
      kind: 'openApp',
      app: 'stocks',
    });
    expect(ShellEngine.run('open store', { mode: 'gateway' }).action).toEqual({
      kind: 'openApp',
      app: 'store',
    });
    expect(ShellEngine.run('open tracker', { mode: 'gateway' }).action).toEqual({
      kind: 'openApp',
      app: 'music',
    });
  });

  it('an unknown app name returns danger lines and NO action (inert by construction)', () => {
    const res = ShellEngine.run('open frobnicator', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('`open` with no argument prompts, without an action', () => {
    const res = ShellEngine.run('open', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('never emits an action in remote or cold mode', () => {
    const server = makeServer();
    expect(ShellEngine.run('open netmap', { mode: 'remote', server }).action).toBeUndefined();
  });

  it('Tab completes the `open` verb and its app-name argument', () => {
    // The verb itself.
    const verb = ShellEngine.candidates('op', { mode: 'gateway' });
    expect(verb.matches).toContain('open');
    // Its app-name argument.
    const arg = ShellEngine.candidates('open ne', { mode: 'gateway' });
    expect(arg.head).toBe('open ');
    expect(arg.matches).toContain('netmap');
    // A full listing when the argument is empty.
    const all = ShellEngine.candidates('open ', { mode: 'gateway' });
    expect(all.matches).toContain('missions');
    expect(all.matches).toContain('vault');
  });
});

describe('ShellEngine — mission verbs (#208)', () => {
  it('`mission list` lists open contracts by id, read-only (no action)', () => {
    const res = ShellEngine.run('mission list', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines.some((l) => l.text.includes('m-t01'))).toBe(true);
  });

  it('`mission accept <id>` returns an acceptMission action', () => {
    const res = ShellEngine.run('mission accept m-t01', { mode: 'gateway' });
    expect(res.action).toEqual({ kind: 'acceptMission', id: 'm-t01' });
  });

  it('an unknown contract id returns danger + no action', () => {
    const res = ShellEngine.run('mission accept m-nope', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('`mission drop` of a non-active contract is inert', () => {
    const res = ShellEngine.run('mission drop m-t01', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('completes the mission subcommands and open contract ids', () => {
    expect(ShellEngine.candidates('mission ', { mode: 'gateway' }).matches).toEqual(
      expect.arrayContaining(['list', 'accept', 'drop']),
    );
    expect(
      ShellEngine.candidates('mission accept ', { mode: 'gateway' }).matches,
    ).toContain('m-t01');
  });
});

describe('ShellEngine — bounce route + connect verbs (#208)', () => {
  it('`bounce add <discovered host>` returns a bounceAdd action', () => {
    const res = ShellEngine.run('bounce add isp-alpha', { mode: 'gateway' });
    expect(res.action).toEqual({ kind: 'bounceAdd', host: 'isp-alpha' });
  });

  it('an unknown/undiscovered host is inert (danger + no action)', () => {
    const res = ShellEngine.run('bounce add zzz-nope', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('`bounce show` on an empty route is a read-only note', () => {
    const res = ShellEngine.run('bounce show', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
  });

  it('`connect` with no route fails loudly and emits no action', () => {
    const res = ShellEngine.run('connect', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('`connect` with a built route returns a connect action', () => {
    const net = useNetworkStore.getState();
    net.selectServer('isp-alpha'); // gateway → isp-alpha (target)
    try {
      const res = ShellEngine.run('connect', { mode: 'gateway' });
      expect(res.action).toEqual({ kind: 'connect', missionId: null });
    } finally {
      useNetworkStore.getState().clearRoute();
    }
  });

  it('completes the bounce subcommands and discovered host ids', () => {
    expect(ShellEngine.candidates('bounce ', { mode: 'gateway' }).matches).toEqual(
      expect.arrayContaining(['add', 'drop', 'show', 'clear']),
    );
    expect(ShellEngine.candidates('bounce add ', { mode: 'gateway' }).matches).toContain(
      'isp-alpha',
    );
  });
});

describe('ShellEngine — economy & maintenance verbs (#208)', () => {
  it('`buy <tool>` returns a buySoftware action for an affordable, unowned tool', () => {
    const res = ShellEngine.run('buy proxy-2', { mode: 'gateway' });
    expect(res.action).toEqual({ kind: 'buySoftware', id: 'proxy-2' });
  });

  it('an already-owned tool is inert (a note, no action)', () => {
    const res = ShellEngine.run('buy crack-1', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
  });

  it('an unaffordable tool fails loudly with no action', () => {
    const res = ShellEngine.run('buy crack-4', { mode: 'gateway' }); // ¢13000 > ¢5000
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('an unknown tool id fails', () => {
    const res = ShellEngine.run('buy nope-9', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('`upgrade <axis>` returns an upgradeHardware action for a known affordable axis', () => {
    const res = ShellEngine.run('upgrade modem', { mode: 'gateway' });
    expect(res.action).toEqual({ kind: 'upgradeHardware', slot: 'modemSpeed' });
  });

  it('an unknown upgrade axis fails', () => {
    const res = ShellEngine.run('upgrade zzz', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('`scrub` fails on an unknown host, and is inert on a host with no prints', () => {
    expect(ShellEngine.run('scrub zzz', { mode: 'gateway' }).action).toBeUndefined();
    const clean = ShellEngine.run('scrub isp-alpha', { mode: 'gateway' });
    expect(clean.action).toBeUndefined(); // no player prints on a fresh box
  });

  it('`enum` refuses while cold-approach is off (default)', () => {
    const res = ShellEngine.run('enum isp-alpha', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('completes tool ids, upgrade axes, and host ids', () => {
    const buy = ShellEngine.candidates('buy ', { mode: 'gateway' }).matches;
    expect(buy).toContain('proxy-2'); // buyable
    expect(buy).not.toContain('crack-1'); // already owned
    expect(ShellEngine.candidates('upgrade ', { mode: 'gateway' }).matches).toContain('modem');
    expect(ShellEngine.candidates('scrub ', { mode: 'gateway' }).matches).toContain('isp-alpha');
    expect(ShellEngine.candidates('enum ', { mode: 'gateway' }).matches).toContain('isp-alpha');
  });
});

describe('ShellEngine — intel verbs (#208 Tier 3)', () => {
  const pop = getPopulation();
  const payer = pop.identities.find(
    (i) => (pop.financial(i.id)?.history.length ?? 0) > 0,
  )!;
  const reset = () => usePlayerStore.setState({ capturedIntel: [], capturedFacts: [] });

  it('reports nothing when nothing is captured (read-only, no action)', () => {
    reset();
    const res = ShellEngine.run('intel', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.text).toMatch(/nothing on record/i);
    expect(ShellEngine.run('whois anyone', { mode: 'gateway' }).action).toBeUndefined();
  });

  it('`whois <name>` prints a captured dossier, only the seen kinds', () => {
    reset();
    usePlayerStore.getState().captureRecord(payer.id, 'civil', 'bank-x', 1);
    usePlayerStore.getState().captureRecord(payer.id, 'financial', 'bank-x', 1);
    const res = ShellEngine.run(`whois ${payer.name}`, { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines.some((l) => l.text.includes(payer.name))).toBe(true);
    expect(res.lines.some((l) => /financial/.test(l.text))).toBe(true);
    // academic was never captured → not shown.
    expect(res.lines.some((l) => /academic/.test(l.text))).toBe(false);
  });

  it('`dossier <id>` opens by identity id', () => {
    reset();
    usePlayerStore.getState().captureRecord(payer.id, 'civil', 'bank-x', 1);
    const res = ShellEngine.run(`dossier ${payer.id}`, { mode: 'gateway' });
    expect(res.lines.some((l) => l.text.includes(payer.name))).toBe(true);
  });

  it('`trace` follows the trail, marking known vs unknown counterparties', () => {
    reset();
    usePlayerStore.getState().captureRecord(payer.id, 'financial', 'bank-x', 1);
    const cp = pop.financial(payer.id)!.history[0]!.counterpartyId;
    // Unknown counterparty → its raw id shows.
    let res = ShellEngine.run(`trace ${payer.name}`, { mode: 'gateway' });
    expect(res.lines.some((l) => l.text.includes(cp))).toBe(true);
    // Read the counterparty's record → it now resolves to a name.
    const cpIdentity = pop.byId.get(cp);
    if (cpIdentity) {
      usePlayerStore.getState().captureRecord(cp, 'civil', 'bank-y', 2);
      res = ShellEngine.run(`trace ${payer.name}`, { mode: 'gateway' });
      expect(res.lines.some((l) => l.text.includes(cpIdentity.name))).toBe(true);
    }
  });

  it('`trace` needs the financial record captured first', () => {
    reset();
    usePlayerStore.getState().captureRecord(payer.id, 'civil', 'bank-x', 1);
    const res = ShellEngine.run(`trace ${payer.name}`, { mode: 'gateway' });
    expect(res.lines[0]?.text).toMatch(/no financial record/i);
  });

  it('completes the intel verbs against captured identity ids', () => {
    reset();
    usePlayerStore.getState().captureRecord(payer.id, 'civil', 'bank-x', 1);
    const stem = payer.id.slice(0, 3);
    expect(
      ShellEngine.candidates(`whois ${stem}`, { mode: 'gateway' }).matches,
    ).toContain(payer.id);
  });
});

describe('ShellEngine — Tier 2: tools detail, vault, pipes (#208)', () => {
  it('`tools` shows each tool with its cost and whether it runs', () => {
    const res = ShellEngine.run('tools', { mode: 'gateway' });
    const cracker = res.lines.find((l) => /Password-Cracker/.test(l.text));
    expect(cracker).toBeDefined();
    expect(cracker!.text).toMatch(/CPU\d/); // per-axis cost
    expect(cracker!.text).toMatch(/runs|needs upgrade/); // loadout fit
  });

  it('`vault` reports an empty vault by default', () => {
    const res = ShellEngine.run('vault', { mode: 'gateway' });
    expect(res.action).toBeUndefined();
    expect(res.lines[0]?.text).toMatch(/vault empty/i);
  });

  it('a pipe filters a listing to matching lines only', () => {
    const res = ShellEngine.run('tools | grep cracker', { mode: 'gateway' });
    expect(res.lines.length).toBeGreaterThan(0);
    expect(res.lines.every((l) => /cracker/i.test(l.text))).toBe(true);
    // the proxy tool is filtered out
    expect(res.lines.some((l) => /proxy-bypass/i.test(l.text))).toBe(false);
  });

  it('a pipe with no match says so', () => {
    const res = ShellEngine.run('tools | grep zzzzz', { mode: 'gateway' });
    expect(res.lines[0]?.text).toMatch(/no lines match/i);
  });

  it('only whitelisted listings can be piped — a write verb is refused', () => {
    const res = ShellEngine.run('buy proxy-2 | grep x', { mode: 'gateway' });
    expect(res.action).toBeUndefined(); // no purchase rides a pipe
    expect(res.lines[0]?.tone).toBe('danger');
  });

  it('a non-list command cannot be piped', () => {
    const res = ShellEngine.run('whoami | grep x', { mode: 'gateway' });
    expect(res.lines[0]?.tone).toBe('danger');
  });
});

describe('ShellEngine — Tier 2b: aliases + run (#208)', () => {
  const clearAliases = () => usePlayerStore.setState({ shellAliases: {} });

  it('`alias name = "body"` returns a setAlias action, quotes stripped', () => {
    clearAliases();
    const res = ShellEngine.run('alias hit = "bounce add isp-alpha; connect"', {
      mode: 'gateway',
    });
    expect(res.action).toEqual({
      kind: 'setAlias',
      name: 'hit',
      body: 'bounce add isp-alpha; connect',
    });
  });

  it('an alias can never shadow a built-in or a debug hook', () => {
    clearAliases();
    expect(ShellEngine.run('alias connect = "x"', { mode: 'gateway' }).action).toBeUndefined();
    expect(ShellEngine.run('alias motherlode = "x"', { mode: 'gateway' }).action).toBeUndefined();
  });

  it('a bare alias name expands to its ;-separated body for the caller to run', () => {
    usePlayerStore.setState({ shellAliases: { hit: 'bounce add isp-alpha; connect' } });
    const res = ShellEngine.run('hit', { mode: 'gateway' });
    expect(res.expand).toEqual(['bounce add isp-alpha', 'connect']);
    expect(res.action).toBeUndefined();
    clearAliases();
  });

  it('`alias` with no args lists what is defined', () => {
    usePlayerStore.setState({ shellAliases: { hit: 'connect' } });
    const res = ShellEngine.run('alias', { mode: 'gateway' });
    expect(res.lines.some((l) => l.text.includes('hit'))).toBe(true);
    clearAliases();
  });

  it('`unalias` removes an alias, or fails on an unknown one', () => {
    usePlayerStore.setState({ shellAliases: { hit: 'connect' } });
    expect(ShellEngine.run('unalias hit', { mode: 'gateway' }).action).toEqual({
      kind: 'removeAlias',
      name: 'hit',
    });
    expect(ShellEngine.run('unalias nope', { mode: 'gateway' }).action).toBeUndefined();
    clearAliases();
  });

  it('a hook is still not Tab-completable after adding alias/run/unalias', () => {
    // Re-assert the 5.15/5.16 guarantee — the new verbs are not hook codes.
    const codes = new Set(CHEATS.map((c) => CheatEngine.normalise(c.code)));
    expect(GATEWAY_COMMANDS.filter((c) => codes.has(c))).toEqual([]);
  });

  it('`run` refuses outside a live hack, and refuses non-disrupter tools', () => {
    // No session in a fresh store → not connected.
    useNetworkStore.setState({ session: null });
    const off = ShellEngine.run('run disrupt', { mode: 'gateway' });
    expect(off.action).toBeUndefined();
    expect(off.lines[0]?.tone).toBe('danger');
  });

  it('completes run + unalias arguments', () => {
    usePlayerStore.setState({ shellAliases: { hit: 'connect' } });
    expect(ShellEngine.candidates('run ', { mode: 'gateway' }).matches).toContain('disrupt');
    expect(ShellEngine.candidates('unalias ', { mode: 'gateway' }).matches).toContain('hit');
    clearAliases();
  });
});

/**
 * §7 promises the Terminal mirrors every UI action. An app that ships without
 * an `open` alias quietly breaks that promise and nothing notices — `finance`
 * and `notifications` both shipped that way and were found by hand.
 */
describe('ShellEngine — every app is reachable from the shell', () => {
  // Every member of AppType, listed rather than derived: a union cannot be
  // enumerated at runtime, so this is the exhaustive-Record discipline in the
  // only form TypeScript allows. Adding an app without adding it here is a
  // type error on the Record below.
  const EVERY_APP: Record<AppType, true> = {
    terminal: true,
    mail: true,
    missions: true,
    netmap: true,
    store: true,
    hardware: true,
    stocks: true,
    vault: true,
    finance: true,
    logs: true,
    irc: true,
    achievements: true,
    investigation: true,
    intel: true,
    notifications: true,
    music: true,
  };

  it('has an alias for every app', () => {
    const reachable = new Set(Object.values(APP_ALIASES));
    for (const app of Object.keys(EVERY_APP) as AppType[]) {
      expect(reachable).toContain(app);
    }
  });

  it('offers the ledger by name, and opens it', () => {
    const r = gateway('open ledger');
    expect(r.action).toEqual({ kind: 'openApp', app: 'finance' });
  });

  it('accepts the plain-language names a player would actually type', () => {
    for (const word of ['finance', 'ledger', 'money', 'rent']) {
      expect(gateway(`open ${word}`).action).toEqual({ kind: 'openApp', app: 'finance' });
    }
  });

  it('lists only names it can actually resolve', () => {
    // The help line is a promise too: every name it prints must open something.
    const help = gateway('open').lines.map((l) => l.text).join(' ');
    for (const name of help.split('·').map((x) => x.trim()).filter(Boolean)) {
      if (!/^[a-z]+$/.test(name)) continue;
      expect(APP_ALIASES[name]).toBeDefined();
    }
  });
});
