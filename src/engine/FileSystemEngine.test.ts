import { describe, it, expect } from 'vitest';
import { FileSystemEngine } from './FileSystemEngine';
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
});
