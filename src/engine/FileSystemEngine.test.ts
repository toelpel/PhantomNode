import { describe, it, expect } from 'vitest';
import { FileSystemEngine, substitutePlaceholders } from './FileSystemEngine';
import { mulberry32 } from './rng';
import type { WorldServer } from '../types/network';
import { TRACKS } from '../data/tracks';
import { CHEATS } from '../data/cheats';
import { SHELL_EGGS } from '../data/shellEggs';
import { GATEWAY_COMMANDS } from './ShellEngine';

const TRACK_IDS = new Set(TRACKS.map((t) => t.id));

function makeServer(over: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 'test-bank',
    name: 'Test Bank',
    ip: '10.1.2.3',
    type: 'bank',
    sector: 'finance',
    securityLevel: 3,
    proxies: 2,
    passwordStrength: 3,
    logs: [],
    x: 0,
    y: 0,
    owner: 'Test Owner',
    connections: [],
    hacked: false,
    owned: false,
    ...over,
  };
}

describe('FileSystemEngine', () => {
  it('returns a stable file table for the same server (cached)', () => {
    const s = makeServer();
    const a = FileSystemEngine.filesFor(s);
    const b = FileSystemEngine.filesFor(s);
    expect(a).toBe(b); // referentially identical — cached
    expect(a.length).toBeGreaterThan(0);
  });

  it('generates the same files for two servers sharing an id', () => {
    const a = FileSystemEngine.filesFor(makeServer({ id: 'dup-server' }));
    const b = FileSystemEngine.filesFor(makeServer({ id: 'dup-server' }));
    expect(a.map((f) => f.name)).toEqual(b.map((f) => f.name));
  });

  it('generates different files for different server ids', () => {
    const a = FileSystemEngine.filesFor(makeServer({ id: 'server-x' }));
    const b = FileSystemEngine.filesFor(makeServer({ id: 'server-y' }));
    expect(a.map((f) => f.name)).not.toEqual(b.map((f) => f.name));
  });

  it('every document has readable contents and a positive sale value', () => {
    const files = FileSystemEngine.filesFor(makeServer({ id: 'content-check' }));
    for (const f of files) {
      expect(f.contents.length).toBeGreaterThan(10);
      expect(f.name).toMatch(/\.\w+$/); // has an extension
      // Collectibles (tracks) and leaked dumps are deliberately not for sale.
      if (f.isTrack || f.isColdDump) continue;
      expect(f.saleValue).toBeGreaterThan(0);
    }
  });

  it('findFile locates a file by name case-insensitively', () => {
    const s = makeServer({ id: 'find-check' });
    const first = FileSystemEngine.filesFor(s)[0]!;
    expect(FileSystemEngine.findFile(s, first.name.toUpperCase())).toBe(first);
    expect(FileSystemEngine.findFile(s, 'does_not_exist.zzz')).toBeUndefined();
  });

  it('exposes a gateway filesystem with at least one hidden file', () => {
    const files = FileSystemEngine.gatewayFiles();
    expect(files.length).toBeGreaterThan(0);
    expect(files.some((f) => f.name.startsWith('.'))).toBe(true);
  });

  // The gateway shelf is the one file table every player reads, on the first
  // boot, for free. So it is also the easiest place to accidentally hand over
  // the two catalogs the game keeps behind guessing: the previous owner's
  // debug hooks (§5.15) and the half of the shell eggs deliberately kept off
  // Tab completion (§5.16). `.bash_history` is the live risk — it is a list of
  // commands by nature, and the temptation is always to make one of them the
  // interesting one. Discoverable eggs are fine: Tab already offers those.
  it('never leaks a hook code or a non-discoverable egg trigger from a gateway file', () => {
    const secrets = [
      ...CHEATS.map((c) => c.code),
      ...SHELL_EGGS.filter((e) => !e.discoverable).flatMap((e) => [
        e.trigger,
        ...(e.aliases ?? []),
      ]),
    ].map((s) => s.toLowerCase());

    for (const f of FileSystemEngine.gatewayFiles()) {
      // Line-wise and exact: a body may *mention* `rm` or `whois`, and
      // `.bash_history` deliberately carries the near-miss spelling of one
      // trigger. What it may never carry is a line that IS a code.
      const lines = f.contents.split('\n').map((l) => l.trim().toLowerCase().replace(/\s+/g, ' '));
      for (const secret of secrets) {
        expect(lines, `${f.name} hands over '${secret}'`).not.toContain(secret);
      }
    }
  });

  it('gives the gateway history only command forms this shell answers', () => {
    const history = FileSystemEngine.gatewayFiles().find((f) => f.name === '.bash_history')!;
    const verbs = history.contents
      .split('\n')
      .map((l) => l.trim().split(/\s+/)[0]!.toLowerCase())
      .filter(Boolean);
    expect(verbs.length).toBeGreaterThan(20);
    for (const verb of verbs) {
      expect(GATEWAY_COMMANDS, `history uses '${verb}'`).toContain(verb);
    }
  });

  it('gives every ordinary file a subject embedded only in the contents', () => {
    const files = FileSystemEngine.filesFor(makeServer({ id: 'subject-check' }));
    // Ordinary documents only — eggs, tracks and leaked dumps deliberately have
    // no subject, which is what keeps them out of `targetFileFor`.
    for (const f of files.filter((x) => !x.isEasterEgg && !x.isTrack && !x.isColdDump)) {
      expect(f.subject).toBeTruthy();
      // The subject is in the body (so cat reveals it)...
      expect(f.contents).toContain(f.subject!);
      // ...but never leaks into the filename (so ls alone can't solve it).
      expect(f.name).not.toContain(f.subject!);
    }
  });

  it('targetFileFor is deterministic and always a real, subject-bearing file', () => {
    const s = makeServer({ id: 'target-check' });
    const a = FileSystemEngine.targetFileFor(s, 'm-42');
    const b = FileSystemEngine.targetFileFor(s, 'm-42');
    expect(a).toBe(b); // same contract → same wanted file
    expect(a).toBeDefined();
    expect(a!.isEasterEgg).toBeFalsy();
    expect(a!.subject).toBeTruthy();
  });

  it('targetFileFor can want different files for different contracts', () => {
    const s = makeServer({ id: 'target-variety' });
    const picks = new Set(
      ['m-1', 'm-2', 'm-3', 'm-4', 'm-5', 'm-6', 'm-7', 'm-8'].map(
        (seed) => FileSystemEngine.targetFileFor(s, seed)?.name,
      ),
    );
    // With several contracts against a multi-file host, not all pick the same.
    expect(picks.size).toBeGreaterThan(1);
  });

  it('built file contents never contain a leftover placeholder token', () => {
    // Guards the whole path: with the empty pool this is the template branch,
    // and once the pool is populated it guards the substitution branch too.
    const files = FileSystemEngine.filesFor(makeServer({ id: 'no-placeholder' }));
    for (const f of files) {
      expect(f.contents).not.toMatch(/\{\{[A-Z_]+\}\}/);
    }
  });
});

describe('substitutePlaceholders', () => {
  it('maps SUBJECT to the file subject and fills decoy tokens', () => {
    const out = substitutePlaceholders(
      'to: {{NAME}} · re: {{SUBJECT}} · amt {{AMOUNT}} · acct {{IBAN}}',
      { subject: 'Jane Doe', rng: mulberry32(123) },
    );
    expect(out).toContain('re: Jane Doe');
    // Every whitelisted token is gone.
    expect(out).not.toMatch(/\{\{(SUBJECT|NAME|IBAN|AMOUNT)\}\}/);
    expect(out).toContain('¢'); // AMOUNT rendered as a credit figure
  });

  it('leaves unknown tokens intact rather than crashing', () => {
    const out = substitutePlaceholders('x {{FOO}} y {{NAME}}', {
      subject: 's',
      rng: mulberry32(1),
    });
    expect(out).toContain('{{FOO}}'); // unknown token untouched
    expect(out).not.toContain('{{NAME}}'); // known token still substituted
  });

  it('is deterministic for the same seed', () => {
    const body = 'from {{NAME}} to {{NAME}} — {{IBAN}}';
    const a = substitutePlaceholders(body, { subject: 's', rng: mulberry32(7) });
    const b = substitutePlaceholders(body, { subject: 's', rng: mulberry32(7) });
    expect(a).toBe(b);
  });
});

// ── leaked full-disk dumps ─────────────────────────────────────────────────────
// A rare `.img` dump of a peer host — the fuller alternative to a scanner
// reconstruction. Like a release it must never be a contract's target file.

describe('leaked dumps in the world', () => {
  const dumpsOn = (s: WorldServer) =>
    FileSystemEngine.filesFor(s).filter((f) => f.isColdDump);

  it('appears on some hosts and not most', () => {
    const hosts = Array.from({ length: 300 }, (_, i) =>
      makeServer({ id: `dump-corpus-${i}`, type: 'corporate', connections: ['peer-x', 'peer-y'] }),
    );
    const rate = hosts.filter((s) => dumpsOn(s).length > 0).length / hosts.length;
    expect(rate).toBeGreaterThan(0.02);
    expect(rate).toBeLessThan(0.35);
  });

  it('images a peer it is wired to, and names that host', () => {
    // Scan a corpus until one drops (deterministic per id), then check it points
    // at a connection rather than itself.
    for (let i = 0; i < 400; i++) {
      const s = makeServer({ id: `dump-peer-${i}`, type: 'cloud', connections: ['peer-a', 'peer-b'] });
      const dump = dumpsOn(s)[0];
      if (!dump) continue;
      expect(dump.dumpServerId).toBeDefined();
      expect(['peer-a', 'peer-b']).toContain(dump.dumpServerId);
      expect(dump.name).toContain(dump.dumpServerId!);
      return;
    }
    throw new Error('no dump dropped across the corpus');
  });

  it('carries no subject, so it can never be a contract target file', () => {
    for (let i = 0; i < 400; i++) {
      const s = makeServer({ id: `dump-sub-${i}`, type: 'darknet', connections: ['p'] });
      const dump = dumpsOn(s)[0];
      if (!dump) continue;
      expect(dump.subject).toBeUndefined();
      expect(dump.saleValue).toBe(0);
      // targetFileFor filters on `!isEasterEgg && subject`, so a dump is excluded.
      const target = FileSystemEngine.targetFileFor(s, 'any-mission');
      expect(target?.isColdDump).not.toBe(true);
      return;
    }
    throw new Error('no dump dropped across the corpus');
  });

  it('is deterministic for a given host', () => {
    const mk = () => makeServer({ id: 'dump-stable', type: 'cloud', connections: ['p1', 'p2'] });
    FileSystemEngine.clearCache();
    const a = FileSystemEngine.filesFor(mk()).filter((f) => f.isColdDump).map((f) => f.name);
    FileSystemEngine.clearCache();
    const b = FileSystemEngine.filesFor(mk()).filter((f) => f.isColdDump).map((f) => f.name);
    expect(a).toEqual(b);
  });
});

// ── music releases ───────────────────────────────────────────────────────────
// Rare `.mod` files among the documents: the only reward in the game that
// isn't money. The load-bearing property is negative — a release must never be
// mistaken for the record a contract wants.

describe('music releases in the world', () => {
  /** A corpus wide enough for a rarity band to mean something. */
  const corpus = (n: number, type: WorldServer['type'] = 'corporate') =>
    Array.from({ length: n }, (_, i) =>
      makeServer({ id: `mod-corpus-${type}-${i}`, type }),
    );

  const releasesOn = (s: WorldServer) =>
    FileSystemEngine.filesFor(s).filter((f) => f.isTrack);

  it('appears on some hosts and not most', () => {
    const hosts = corpus(300);
    const withRelease = hosts.filter((s) => releasesOn(s).length > 0).length;
    const rate = withRelease / hosts.length;
    expect(rate).toBeGreaterThan(0.03);
    expect(rate).toBeLessThan(0.30);
  });

  it('places at most one per host', () => {
    for (const s of corpus(120)) {
      expect(releasesOn(s).length).toBeLessThanOrEqual(1);
    }
  });

  it('is deterministic for a given host', () => {
    const a = FileSystemEngine.filesFor(makeServer({ id: 'mod-stable' }));
    const b = FileSystemEngine.filesFor(makeServer({ id: 'mod-stable' }));
    expect(a.filter((f) => f.isTrack).map((f) => f.trackId)).toEqual(
      b.filter((f) => f.isTrack).map((f) => f.trackId),
    );
  });

  it('spreads across the drop pool instead of stalling on one release', () => {
    const found = new Set(
      corpus(400, 'darknet').flatMap((s) =>
        releasesOn(s).map((f) => f.trackId!),
      ),
    );
    expect(found.size).toBeGreaterThan(1);
  });

  it('turns up more often where the scene lives', () => {
    const rate = (type: WorldServer['type']) =>
      corpus(400, type).filter((s) => releasesOn(s).length > 0).length / 400;
    expect(rate('darknet')).toBeGreaterThan(rate('corporate'));
  });

  it('is never a contract objective', () => {
    // The exclusion is structural — a release carries no `subject`, and
    // `targetFileFor` only ever picks subject-bearing files — but it is
    // load-bearing enough to assert directly. A decoy the player cannot
    // deliver would quietly poison the subject-of-record puzzle.
    for (const s of corpus(200)) {
      for (const seed of ['a', 'b', 'c']) {
        const target = FileSystemEngine.targetFileFor(s, seed);
        if (target) expect(target.isTrack).toBeFalsy();
      }
    }
  });

  it('carries no sale value and no subject', () => {
    const releases = corpus(300).flatMap(releasesOn);
    expect(releases.length).toBeGreaterThan(0);
    for (const f of releases) {
      expect(f.saleValue).toBe(0);
      expect(f.subject).toBeUndefined();
      expect(f.trackId).toBeTruthy();
      expect(f.name.endsWith('.mod')).toBe(true);
      // The NFO is what identifies it before the player spends trace on it.
      expect(f.contents.length).toBeGreaterThan(80);
    }
  });

  it('names a release that resolves to a real track', () => {
    for (const f of corpus(300).flatMap(releasesOn)) {
      expect(TRACK_IDS.has(f.trackId!)).toBe(true);
    }
  });

  it('never sits on the player’s own gateway', () => {
    expect(FileSystemEngine.gatewayFiles().some((f) => f.isTrack)).toBe(false);
  });
});
