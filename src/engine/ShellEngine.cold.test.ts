import { describe, it, expect } from 'vitest';
import {
  ShellEngine,
  COLD_COMMANDS,
  GATEWAY_COMMANDS,
  REMOTE_COMMANDS,
  type ShellContext,
} from './ShellEngine';
import { ColdEngine } from './ColdEngine';
import { CHEATS } from '../data/cheats';
import { SHELL_EGGS } from '../data/shellEggs';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Sector } from '../types/sector';
import type { SystemImage } from '../types/cold';

function makeServer(over: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 'cold-target',
    name: 'Meridian Systems',
    ip: '10.4.4.4',
    type: 'corporate',
    sector: 'core' as Sector,
    securityLevel: 4 as SecurityLevel,
    proxies: 1,
    passwordStrength: 2,
    logs: [],
    x: 0,
    y: 0,
    owner: 'Meridian',
    connections: [],
    hacked: false,
    owned: false,
    ...over,
  };
}

const IMAGE: SystemImage = ColdEngine.imageFor(makeServer(), 42);

function ctx(over: Partial<ShellContext['cold']> = {}): ShellContext {
  return {
    mode: 'cold',
    image: IMAGE,
    cold: { found: [], cwd: '/', noise: 0, ...over },
  };
}

const text = (r: { lines: { text: string }[] }) => r.lines.map((l) => l.text).join('\n');
const run = (input: string, over?: Partial<ShellContext['cold']>) =>
  ShellEngine.run(input, ctx(over));

describe('ShellEngine — cold mode basics', () => {
  it('lists a directory, and says so when there is nothing there', () => {
    expect(text(run('ls /etc'))).toContain('/etc:');
    expect(text(run('ls /nowhere'))).toContain('no such directory');
  });

  it('walks with cd and reports where it landed', () => {
    expect(run('cd /etc').cold?.cwd).toBe('/etc');
    expect(run('cd /etc/../home').cold?.cwd).toBe('/home');
    expect(run('cd', {}).cold?.cwd).toBe('/');
    expect(text(run('cd /does/not/exist'))).toContain('no such directory');
  });

  it('resolves a relative path against the working directory', () => {
    const out = text(run('cat hostname', { cwd: '/etc' }));
    expect(out).toContain('/etc/hostname');
    expect(out).toContain(IMAGE.hostname);
  });

  it('reads a file and charges for it', () => {
    const r = run('cat /etc/hostname');
    expect(r.cold?.noise).toBe(ColdEngine.noiseCost('cat'));
    expect(text(r)).toContain(IMAGE.hostname);
  });

  it('a missing file is an error, not a silent empty read', () => {
    expect(text(run('cat /etc/nope'))).toContain('No such file');
  });

  it('shows the process, service and user tables', () => {
    expect(text(run('ps'))).toContain('/sbin/init');
    expect(text(run('netstat'))).toContain('22/tcp');
    expect(text(run('users'))).toContain('root');
  });

  it('never claims you are on the box', () => {
    expect(text(run('whoami'))).toContain('copy');
  });

  it('leaves on exit, keeping the evidence', () => {
    expect(run('exit').disconnect).toBe(true);
  });

  it('an unknown verb gets the ordinary not-found line', () => {
    expect(text(run('frobnicate'))).toContain('command not found');
  });
});

describe('ShellEngine — cold mode search', () => {
  it('prices a whole-tree grep above a scoped one', () => {
    const broad = run('grep root /');
    const scoped = run('grep root /etc');
    expect(broad.cold!.noise!).toBeGreaterThan(scoped.cold!.noise!);
  });

  it('scopes an unqualified grep to the working directory', () => {
    // Not the whole tree: an unscoped grep from inside /etc must not silently
    // become the loudest command in the mode.
    const r = run('grep root', { cwd: '/etc' });
    expect(r.cold!.noise).toBe(ColdEngine.noiseCost('grep', false));
    expect(text(r)).not.toContain('/home/');
  });

  it('reports a miss rather than nothing at all', () => {
    expect(text(run('grep zzzznotathing /'))).toContain('no match');
    expect(text(run('find zzzznotathing'))).toContain('nothing named');
  });

  it('find searches names and grep searches bodies', () => {
    expect(text(run('find hostname'))).toContain('/etc/hostname');
    expect(text(run('find Authorised'))).toContain('nothing named');
    expect(text(run('grep Authorised /'))).toContain('/etc/motd');
  });
});

describe('ShellEngine — cold mode evidence', () => {
  const first = IMAGE.chain[0]!;

  it('reading an artifact logs the flaw and hands over the lead', () => {
    const r = run(`${first.verb} ${first.path}`);
    expect(r.cold?.banked).toBe(first.id);
    const out = text(r);
    expect(out).toContain('FLAW LOGGED');
    expect(out).toContain(first.label);
    if (first.yields) expect(out).toContain(first.yields);
  });

  it('re-reading an artifact already logged banks nothing further', () => {
    const r = run(`${first.verb} ${first.path}`, { found: [first.id] });
    expect(r.cold?.banked).toBeUndefined();
    expect(r.cold?.noise).toBeGreaterThan(0); // still costs to read it again
  });

  it('logs the flaw for any read that actually shows the contents', () => {
    // `strings` on a text file is a pointless habit, not a wrong answer — the
    // evidence is on screen either way, and refusing to log it is a trap.
    const textLink = IMAGE.chain.find((l) => l.verb === 'cat')!;
    expect(run(`strings ${textLink.path}`).cold?.banked).toBe(textLink.id);
  });

  it('a binary keeps its strings from cat', () => {
    const bin = IMAGE.files.find((f) => f.binary);
    if (!bin) return;
    const viaCat = text(run(`cat ${bin.path}`));
    expect(viaCat).toContain('binary file');
    expect(viaCat).not.toContain(bin.contents.split('\n')[0]);
    expect(text(run(`strings ${bin.path}`))).toContain(bin.contents.split('\n')[0]);
  });

  it('the evidence list opens empty with a place to start, not a blank', () => {
    const out = text(run('evidence'));
    expect(out).toContain(`0 / ${IMAGE.chain.length}`);
    expect(out).toContain('netstat');
  });

  it('names the door the chain opens, before a single file is read', () => {
    const out = text(run('evidence'));
    expect(out).toContain('door:');
    expect(out).toContain(ColdEngine.payoutLabel(IMAGE.payoutKind));
  });

  it('a partial capture cannot read a link beyond its depth', () => {
    // The file of a beyond-depth link is absent from the captured view, so the
    // shell simply cannot reach it — no offline read, no bank.
    const deepChainImage = ColdEngine.imageFor(
      makeServer({ id: 'deep', securityLevel: 5 as SecurityLevel }),
      9,
    );
    const view = ColdEngine.capturedView(deepChainImage, 0.35);
    const depth = view.capturedDepth!;
    expect(depth).toBeLessThan(deepChainImage.chain.length);
    const beyond = deepChainImage.chain[depth]!;
    const partialCtx: ShellContext = {
      mode: 'cold',
      image: view,
      cold: { found: [], cwd: '/', noise: 0 },
    };
    const r = ShellEngine.run(`cat ${beyond.path}`, partialCtx);
    expect(text(r)).toContain('No such file');
    expect(r.cold?.banked).toBeUndefined();
  });

  it('the evidence list reports flaws that lie beyond the capture', () => {
    const deepChainImage = ColdEngine.imageFor(
      makeServer({ id: 'deep2', securityLevel: 5 as SecurityLevel }),
      4,
    );
    const view = ColdEngine.capturedView(deepChainImage, 0.35);
    const partialCtx: ShellContext = {
      mode: 'cold',
      image: view,
      cold: { found: view.chain.slice(0, view.capturedDepth!).map((l) => l.id), cwd: '/', noise: 0 },
    };
    expect(text(ShellEngine.run('evidence', partialCtx))).toContain('beyond this capture');
  });

  it('the evidence list names what you hold and the leads you have not followed', () => {
    const out = text(run('evidence', { found: [first.id] }));
    expect(out).toContain(`1 / ${IMAGE.chain.length}`);
    expect(out).toContain(first.label);
    if (first.yields) expect(out).toContain(first.yields);
  });

  it('the evidence list is free — reading your own notes is not enumeration', () => {
    expect(run('evidence').cold?.noise).toBeUndefined();
    expect(run('ls /').cold?.noise).toBeUndefined();
  });
});

describe('ShellEngine — cold mode exploit', () => {
  const all = IMAGE.chain.map((l) => l.id);

  it('refuses to build from too little, and says how much is missing', () => {
    const out = text(run('exploit'));
    expect(out).toContain(`0 / ${IMAGE.chain.length}`);
    expect(run('exploit').cold?.exploit).toBeUndefined();
  });

  it('builds once the chain is complete', () => {
    expect(run('exploit', { found: all }).cold?.exploit).toBe(true);
  });

  it('builds from a partial chain too', () => {
    const half = all.slice(0, Math.ceil(all.length / 2));
    expect(run('exploit', { found: half }).cold?.exploit).toBe(true);
  });
});

describe('ShellEngine — cold mode is somebody else’s machine', () => {
  it('no debug hook resolves here', () => {
    // The gateway's hooks are the gateway's. He wired his own box, not theirs.
    for (const cheat of CHEATS) {
      const r = run(cheat.code);
      expect(text(r), `hook "${cheat.code}" answered in cold mode`).toContain(
        'command not found',
      );
      expect(r.fx).toBeUndefined();
    }
  });

  it('no shell egg fires here either', () => {
    for (const egg of SHELL_EGGS) {
      // Only the eggs whose trigger is not also a cold verb — `top` and `sudo`
      // are real commands here and answer as themselves.
      const first = egg.trigger.split(/\s+/)[0]!;
      if (COLD_COMMANDS.includes(first)) continue;
      expect(run(egg.trigger).fx, `egg "${egg.trigger}" drew in cold mode`).toBeUndefined();
    }
  });

  it('gateway-only conveniences are not reachable', () => {
    for (const cmd of ['wallet', 'tools', 'status', 'scan', 'neofetch', 'hack']) {
      expect(text(run(cmd))).toContain('command not found');
    }
  });
});

describe('ShellEngine — cold mode completion', () => {
  const candidates = (input: string, over?: Partial<ShellContext['cold']>) =>
    ShellEngine.candidates(input, ctx(over)).matches;

  it('offers the cold verbs', () => {
    expect(candidates('ev')).toContain('evidence');
    expect(candidates('str')).toContain('strings');
  });

  it('offers nothing that belongs to another mode', () => {
    const coldSet = new Set(COLD_COMMANDS);
    const foreign = [...GATEWAY_COMMANDS, ...REMOTE_COMMANDS].filter((c) => !coldSet.has(c));
    for (const cmd of foreign) {
      for (let i = 1; i <= cmd.length; i++) {
        expect(
          candidates(cmd.slice(0, i)),
          `completion in cold mode offered "${cmd}"`,
        ).not.toContain(cmd);
      }
    }
  });

  it('still cannot leak a debug hook', () => {
    // Re-asserted here because adding a command list is precisely the edit that
    // would break the Phase 5.15 guarantee without anyone noticing.
    for (const cheat of CHEATS) {
      for (let i = 1; i <= cheat.code.length; i++) {
        expect(candidates(cheat.code.slice(0, i))).not.toContain(cheat.code);
      }
    }
  });

  it('completes absolute paths against the whole tree', () => {
    expect(candidates('cat /etc/host')).toContain('/etc/hostname');
  });

  it('completes bare paths against the working directory, one level deep', () => {
    const matches = candidates('cat host', { cwd: '/etc' });
    expect(matches).toContain('hostname');
    expect(matches.every((m) => !m.slice(0, -1).includes('/'))).toBe(true);
  });

  it('does not complete a path for a verb that does not take one', () => {
    expect(candidates('evidence /et')).toHaveLength(0);
  });
});
