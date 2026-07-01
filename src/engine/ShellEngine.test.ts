import { describe, it, expect } from 'vitest';
import { ShellEngine } from './ShellEngine';
import { FileSystemEngine } from './FileSystemEngine';
import type { WorldServer } from '../types/network';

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
