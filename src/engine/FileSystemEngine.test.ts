import { describe, it, expect } from 'vitest';
import { FileSystemEngine, substitutePlaceholders } from './FileSystemEngine';
import { mulberry32 } from './rng';
import type { WorldServer } from '../types/network';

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

  it('every file has readable contents and a positive sale value', () => {
    const files = FileSystemEngine.filesFor(makeServer({ id: 'content-check' }));
    for (const f of files) {
      expect(f.contents.length).toBeGreaterThan(10);
      expect(f.saleValue).toBeGreaterThan(0);
      expect(f.name).toMatch(/\.\w+$/); // has an extension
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

  it('gives every ordinary file a subject embedded only in the contents', () => {
    const files = FileSystemEngine.filesFor(makeServer({ id: 'subject-check' }));
    for (const f of files.filter((x) => !x.isEasterEgg)) {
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
