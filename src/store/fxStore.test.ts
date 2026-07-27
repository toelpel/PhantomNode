import { describe, it, expect, beforeEach } from 'vitest';
import { useFxStore } from './fxStore';

/**
 * The single live slot.
 *
 * The store's whole job is arbitration and cleanup, so these assert exactly
 * that: what wins a collision, what a player interrupt may and may not stop,
 * and that a stale timer can never clear the cue that replaced it.
 */

beforeEach(() => {
  useFxStore.setState({ cue: null, nonce: 0, startedAt: 0 });
});

const fx = () => useFxStore.getState();

describe('fxStore.fire', () => {
  it('takes a cue when nothing is running', () => {
    expect(fx().fire('degauss')).toBe(true);
    expect(fx().cue?.id).toBe('degauss');
  });

  it('refuses an unknown id rather than parking an empty slot', () => {
    expect(fx().fire('nope' as never)).toBe(false);
    expect(fx().cue).toBeNull();
  });

  it('replaces an ordinary running cue', () => {
    fx().fire('degauss');
    expect(fx().fire('one_up')).toBe(true);
    expect(fx().cue?.id).toBe('one_up');
  });

  it('refuses to replace an uninterruptible cue', () => {
    fx().fire('wipe');
    expect(fx().fire('degauss')).toBe(false);
    expect(fx().cue?.id).toBe('wipe');
  });

  it('bumps the nonce on a re-fire so the same cue replays', () => {
    fx().fire('degauss');
    const first = fx().nonce;
    fx().fire('degauss');
    expect(fx().nonce).toBeGreaterThan(first);
    expect(fx().cue?.id).toBe('degauss');
  });
});

describe('fxStore interrupts', () => {
  it('lets a player interrupt an ordinary cue', () => {
    fx().fire('digital_rain');
    fx().interrupt();
    expect(fx().cue).toBeNull();
  });

  it('lets a player interrupt even the uninterruptible-by-cue wipe', () => {
    // `uninterruptible` is about CUE collisions. A keypress still ends it —
    // only `holdsKeyboard` refuses the player, and the wipe does not carry it.
    fx().fire('wipe');
    fx().interrupt();
    expect(fx().cue).toBeNull();
  });

  it('refuses a player interrupt on the one cue that holds the keyboard', () => {
    fx().fire('whois_takeover');
    fx().interrupt();
    expect(fx().cue?.id).toBe('whois_takeover');
    expect(fx().keyboardHeld()).toBe(true);
  });

  it('cancels the keyboard-holding cue for a system event regardless', () => {
    // The exception protects a joke, never the run. A breach starting, a trace
    // warning or an intrusion must always get the keyboard back.
    fx().fire('whois_takeover');
    fx().cancel();
    expect(fx().cue).toBeNull();
    expect(fx().keyboardHeld()).toBe(false);
  });
});

describe('fxStore.finish', () => {
  it('clears the cue it was scheduled for', () => {
    fx().fire('degauss');
    fx().finish(fx().nonce);
    expect(fx().cue).toBeNull();
  });

  it('ignores a stale timer from a cue that was already replaced', () => {
    fx().fire('degauss');
    const stale = fx().nonce;
    fx().fire('one_up');
    fx().finish(stale);
    // The replacement survives — otherwise the first cue's timer would cut the
    // second one off partway through, which looks exactly like a bug.
    expect(fx().cue?.id).toBe('one_up');
  });
});
