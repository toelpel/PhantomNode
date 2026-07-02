import { describe, it, expect } from 'vitest';
import { SideChannelEngine } from './SideChannelEngine';
import type { WorldServer } from '../types/network';

/** Minimal server stub — only the fields the engine reads. */
function server(cooldowns?: Record<string, number>): WorldServer {
  return { sideChannelCooldowns: cooldowns } as unknown as WorldServer;
}

describe('SideChannelEngine.cooldownUntil', () => {
  it('is 0 for a never-used channel (no map, or missing key)', () => {
    expect(SideChannelEngine.cooldownUntil(server(), 'fin-sweep')).toBe(0);
    expect(
      SideChannelEngine.cooldownUntil(server({ 'fin-tip': 500 }), 'fin-sweep'),
    ).toBe(0);
  });

  it('returns the stored expiry tick for a used channel', () => {
    expect(
      SideChannelEngine.cooldownUntil(server({ 'fin-sweep': 12345 }), 'fin-sweep'),
    ).toBe(12345);
  });
});

describe('SideChannelEngine.isOnCooldown', () => {
  it('is on cooldown right up to (but not including) the expiry tick', () => {
    const s = server({ 'fin-sweep': 1000 });
    expect(SideChannelEngine.isOnCooldown(s, 'fin-sweep', 999)).toBe(true);
    expect(SideChannelEngine.isOnCooldown(s, 'fin-sweep', 1000)).toBe(false);
    expect(SideChannelEngine.isOnCooldown(s, 'fin-sweep', 1001)).toBe(false);
  });

  it('is never on cooldown for an unused channel', () => {
    expect(SideChannelEngine.isOnCooldown(server(), 'fin-sweep', 0)).toBe(false);
  });

  it('locks only the pulled channel, not its siblings on the same host', () => {
    const s = server({ 'fin-sweep': 5000 });
    expect(SideChannelEngine.isOnCooldown(s, 'fin-sweep', 100)).toBe(true);
    expect(SideChannelEngine.isOnCooldown(s, 'fin-tip', 100)).toBe(false);
  });
});

describe('SideChannelEngine.remainingTicks', () => {
  it('counts down and floors at zero', () => {
    const s = server({ 'fin-sweep': 1000 });
    expect(SideChannelEngine.remainingTicks(s, 'fin-sweep', 400)).toBe(600);
    expect(SideChannelEngine.remainingTicks(s, 'fin-sweep', 1000)).toBe(0);
    expect(SideChannelEngine.remainingTicks(s, 'fin-sweep', 9999)).toBe(0);
  });
});

describe('SideChannelEngine.formatRemaining', () => {
  it('renders ready when nothing is left', () => {
    expect(SideChannelEngine.formatRemaining(0)).toBe('ready');
    expect(SideChannelEngine.formatRemaining(-10)).toBe('ready');
  });

  it('renders days + hours, hours, or minutes as appropriate', () => {
    expect(SideChannelEngine.formatRemaining(24 * 60)).toBe('1d 0h');
    expect(SideChannelEngine.formatRemaining(25 * 60)).toBe('1d 1h');
    expect(SideChannelEngine.formatRemaining(3 * 60)).toBe('3h');
    expect(SideChannelEngine.formatRemaining(45)).toBe('45m');
  });

  it('a full cooldown reads as 4 days', () => {
    expect(SideChannelEngine.formatRemaining(SideChannelEngine.COOLDOWN_TICKS)).toBe(
      '4d 0h',
    );
  });
});
