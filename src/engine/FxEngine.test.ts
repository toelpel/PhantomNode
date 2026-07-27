import { describe, it, expect } from 'vitest';
import { FxEngine, KEYBOARD_HOLD_CAP_MS } from './FxEngine';
import type { FxContext } from '../types/fx';

const DESKTOP: FxContext = {
  hackPhase: null,
  reducedMotion: false,
  screenEffects: true,
  mobile: false,
};

describe('FxEngine.resolve', () => {
  it('returns a cue for a known id', () => {
    const cue = FxEngine.resolve('degauss');
    expect(cue?.id).toBe('degauss');
    expect(cue?.scope).toBe('screen');
    expect(cue?.durationMs).toBeGreaterThan(0);
  });

  it('returns null for an unknown id', () => {
    // The catalog invariant leans on this: an egg naming a cue nobody renders
    // must be detectable, not silently ignored.
    expect(FxEngine.resolve('not_a_cue')).toBeNull();
    expect(FxEngine.resolve(undefined)).toBeNull();
    expect(FxEngine.resolve(null)).toBeNull();
  });

  it('every advertised id resolves', () => {
    for (const id of FxEngine.cueIds()) {
      expect(FxEngine.resolve(id), id).not.toBeNull();
    }
  });
});

describe('FxEngine.eligible', () => {
  it('plays on an idle desktop', () => {
    expect(FxEngine.eligible(FxEngine.resolve('degauss'), DESKTOP)).toBe('play');
  });

  it('drops during every live hack phase', () => {
    // Not "queue" — an effect that fires four minutes later, with no memory of
    // why, is worse than one that never fires.
    for (const phase of ['connecting', 'proxies', 'password', 'access', 'cleaning']) {
      expect(
        FxEngine.eligible(FxEngine.resolve('digital_rain'), { ...DESKTOP, hackPhase: phase }),
        phase,
      ).toBe('drop');
    }
  });

  it('plays in the phases that are not a live breach', () => {
    for (const phase of ['idle', 'routing', 'complete', null, undefined]) {
      expect(
        FxEngine.eligible(FxEngine.resolve('degauss'), { ...DESKTOP, hackPhase: phase }),
        String(phase),
      ).toBe('play');
    }
  });

  it('degrades to text under reduced motion', () => {
    expect(
      FxEngine.eligible(FxEngine.resolve('digital_rain'), { ...DESKTOP, reducedMotion: true }),
    ).toBe('text');
  });

  it('degrades to text when screen effects are switched off', () => {
    expect(
      FxEngine.eligible(FxEngine.resolve('digital_rain'), { ...DESKTOP, screenEffects: false }),
    ).toBe('text');
  });

  it('keeps the two axes independent', () => {
    // A player who wants motion but not the eggs, and vice versa, must both be
    // expressible — that is the entire reason screen effects is its own flag.
    expect(
      FxEngine.eligible(FxEngine.resolve('degauss'), {
        ...DESKTOP,
        reducedMotion: false,
        screenEffects: true,
      }),
    ).toBe('play');
    expect(
      FxEngine.eligible(FxEngine.resolve('degauss'), {
        ...DESKTOP,
        reducedMotion: true,
        screenEffects: true,
      }),
    ).toBe('text');
  });

  it('degrades desktop-only cues to text on the mobile shell', () => {
    const mobile = { ...DESKTOP, mobile: true };
    // These need a windowed desktop to mean anything.
    expect(FxEngine.eligible(FxEngine.resolve('locomotive'), mobile)).toBe('text');
    expect(FxEngine.eligible(FxEngine.resolve('no_exit'), mobile)).toBe('text');
    expect(FxEngine.eligible(FxEngine.resolve('grid_tilt'), mobile)).toBe('text');
    // The rest play fine on a phone.
    expect(FxEngine.eligible(FxEngine.resolve('degauss'), mobile)).toBe('play');
  });

  it('answers text rather than throwing when there is no cue at all', () => {
    expect(FxEngine.eligible(null, DESKTOP)).toBe('text');
  });

  it('drops mid-hack even with every other flag friendly', () => {
    // The hack check must be first: a player in reduced motion mid-breach still
    // gets `drop`, not `text`, because printing a wall of egg prose over a live
    // trace is its own kind of wrong.
    expect(
      FxEngine.eligible(FxEngine.resolve('wipe'), {
        hackPhase: 'proxies',
        reducedMotion: true,
        screenEffects: false,
        mobile: true,
      }),
    ).toBe('drop');
  });
});

describe('FxEngine.preempt', () => {
  it('lets an incoming cue replace an ordinary active one', () => {
    const active = FxEngine.resolve('degauss')!;
    const incoming = FxEngine.resolve('one_up')!;
    expect(FxEngine.preempt(active, incoming)).toBe(incoming);
  });

  it('takes the incoming cue when nothing is running', () => {
    const incoming = FxEngine.resolve('degauss')!;
    expect(FxEngine.preempt(null, incoming)).toBe(incoming);
  });

  it('refuses to replace an uninterruptible cue', () => {
    // A wipe another effect cuts in half reads as the renderer failing rather
    // than as the shell eating itself.
    const active = FxEngine.resolve('wipe')!;
    const incoming = FxEngine.resolve('degauss')!;
    expect(FxEngine.preempt(active, incoming)).toBe(active);
  });

  it('marks exactly the two cues that are about their own length', () => {
    const uninterruptible = FxEngine.cueIds().filter(
      (id) => FxEngine.resolve(id)!.uninterruptible,
    );
    expect(uninterruptible.sort()).toEqual(['whois_takeover', 'wipe']);
  });
});

describe('FxEngine duration + interrupt policy', () => {
  it('measures durations in wall-clock milliseconds, not ticks', () => {
    // Nothing here reads the game clock, so a player at 4× gets the same
    // theatre as one at 1×. The assertion is the absence of a speed argument.
    for (const id of FxEngine.cueIds()) {
      const cue = FxEngine.resolve(id)!;
      expect(cue.durationMs, id).toBeGreaterThan(100);
      expect(cue.durationMs, id).toBeLessThanOrEqual(KEYBOARD_HOLD_CAP_MS);
    }
  });

  it('caps the keyboard-holding cue independently of its own animation', () => {
    const typewriter = FxEngine.resolve('whois_takeover')!;
    expect(FxEngine.effectiveDurationMs(typewriter)).toBeLessThanOrEqual(
      KEYBOARD_HOLD_CAP_MS,
    );
  });

  it('lets the player interrupt everything except the one cue that holds the keyboard', () => {
    const holding = FxEngine.cueIds().filter(
      (id) => !FxEngine.playerCanInterrupt(FxEngine.resolve(id)!),
    );
    expect(holding).toEqual(['whois_takeover']);
  });

  it('gives every terminal cue a terminal scope and every screen cue a screen scope', () => {
    // The FX layer renders `screen` and the Terminal renders `terminal`; a cue
    // in the wrong bucket renders nowhere and fails silently.
    expect(FxEngine.resolve('asterisks')!.scope).toBe('terminal');
    expect(FxEngine.resolve('procmon')!.scope).toBe('terminal');
    expect(FxEngine.resolve('whois_takeover')!.scope).toBe('terminal');
    expect(FxEngine.resolve('digital_rain')!.scope).toBe('screen');
  });
});
