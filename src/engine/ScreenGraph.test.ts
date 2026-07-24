import { describe, it, expect } from 'vitest';
import { ScreenGraph } from './ScreenGraph';

const base = { recordDb: undefined, connections: [] as string[] };

describe('ScreenGraph.screensFor', () => {
  it('always offers files + logs + a locked admin door', () => {
    const ids = ScreenGraph.screensFor(base).map((s) => s.id);
    expect(ids).toContain('files');
    expect(ids).toContain('logs');
    expect(ids).toContain('admin');
  });

  it('admin is present but locked (a visible door)', () => {
    const admin = ScreenGraph.screensFor(base).find((s) => s.id === 'admin')!;
    expect(admin.locked).toBe(true);
    expect(ScreenGraph.screensFor(base).find((s) => s.id === 'files')!.locked).toBe(false);
  });

  it('offers a links screen only when the host has connections', () => {
    expect(ScreenGraph.screensFor(base).some((s) => s.id === 'links')).toBe(false);
    expect(
      ScreenGraph.screensFor({ ...base, connections: ['a', 'b'] }).some((s) => s.id === 'links'),
    ).toBe(true);
  });

  it('labels the files screen RECORDS on a registry host', () => {
    expect(ScreenGraph.screensFor(base).find((s) => s.id === 'files')!.label).toBe('FILES');
    expect(
      ScreenGraph.screensFor({ ...base, recordDb: 'criminal' }).find((s) => s.id === 'files')!.label,
    ).toBe('RECORDS');
  });
});
