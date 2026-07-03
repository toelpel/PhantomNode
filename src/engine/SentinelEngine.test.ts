import { describe, it, expect } from 'vitest';
import {
  SentinelEngine,
  ARM_THRESHOLD,
  BASE_CONFIDENCE,
  POST_FIRE_CONFIDENCE,
  TELEGRAPH_TICKS,
  COOLDOWN_TICKS,
  TELL_WEIGHT,
  type SentinelState,
} from './SentinelEngine';

/** Hand-built state so tests never couple to how startHack seeds a sentinel. */
function fixture(over: Partial<SentinelState> = {}): SentinelState {
  return {
    confidence: 0,
    tells: { dwell: 0, fumble: 0, repeat: 0, noisy: 0 },
    armed: null,
    telegraphedAtTick: null,
    cooldownUntilTick: 0,
    blindSpot: false,
    firstArmSuppressed: false,
    surgeUntilTick: 0,
    reCipherNonce: 0,
    lockHardenNonce: 0,
    disruptCooldownUntil: 0,
    newsPosted: false,
    ...over,
  };
}

/** Feed the same tell N times from tick 0, threading state. */
function feed(
  state: SentinelState,
  tell: Parameters<typeof SentinelEngine.observe>[1],
  times: number,
): SentinelState {
  let s = state;
  for (let i = 0; i < times; i++) s = SentinelEngine.observe(s, tell, 0);
  return s;
}

describe('SentinelEngine.hasSentinel', () => {
  it('fields a sentinel by archetype, not by security level', () => {
    // The gate reads only the archetype (via type) — security level is
    // irrelevant here, which is the whole point of the decoupling.
    // Fortress & Adaptive defend (bank, cloud) …
    expect(SentinelEngine.hasSentinel({ type: 'bank' })).toBe(true);
    expect(SentinelEngine.hasSentinel({ type: 'cloud' })).toBe(true);
    // … Maze / Watched / Legacy don't (corporate, academic, isp).
    expect(SentinelEngine.hasSentinel({ type: 'corporate' })).toBe(false);
    expect(SentinelEngine.hasSentinel({ type: 'academic' })).toBe(false);
    expect(SentinelEngine.hasSentinel({ type: 'isp' })).toBe(false);
  });

  it('respects an explicit archetype override', () => {
    // A corporate box is a Maze by default (no sentinel) — override to fortress.
    expect(SentinelEngine.hasSentinel({ type: 'corporate' })).toBe(false);
    expect(
      SentinelEngine.hasSentinel({ type: 'corporate', archetype: 'fortress' }),
    ).toBe(true);
  });
});

describe('SentinelEngine.initial', () => {
  it('starts a normal sentinel at baseline suspicion', () => {
    expect(SentinelEngine.initial().confidence).toBe(BASE_CONFIDENCE);
  });

  it('starts a blind-spot sentinel lower than a normal one', () => {
    const blind = SentinelEngine.initial({ blindSpot: true });
    expect(blind.confidence).toBeLessThan(BASE_CONFIDENCE);
    expect(blind.blindSpot).toBe(true);
  });

  it('boots hotter with a positive start bias (Adaptive)', () => {
    const hot = SentinelEngine.initial({ startBias: 25 });
    expect(hot.confidence).toBe(BASE_CONFIDENCE + 25);
    expect(hot.confidence).toBeGreaterThan(SentinelEngine.initial().confidence);
  });

  it('a blind spot ignores the start bias entirely', () => {
    expect(SentinelEngine.initial({ blindSpot: true, startBias: 25 }).confidence).toBe(0);
  });

  it('clamps the biased start into the valid confidence band', () => {
    expect(SentinelEngine.initial({ startBias: 9999 }).confidence).toBe(ARM_THRESHOLD);
    expect(SentinelEngine.initial({ startBias: -9999 }).confidence).toBe(0);
  });
});

describe('SentinelEngine.observe — confidence', () => {
  it('climbs by the tell weight and is capped at the threshold', () => {
    const one = SentinelEngine.observe(fixture(), 'dwell', 0);
    expect(one.confidence).toBe(TELL_WEIGHT.dwell);
    const maxed = feed(fixture(), 'fumble', 100);
    expect(maxed.confidence).toBe(ARM_THRESHOLD);
  });

  it('reads fumbling and repeating louder than dwelling', () => {
    expect(TELL_WEIGHT.fumble).toBeGreaterThan(TELL_WEIGHT.dwell);
    expect(TELL_WEIGHT.repeat).toBeGreaterThan(TELL_WEIGHT.dwell);
    const dwelled = SentinelEngine.observe(fixture(), 'dwell', 0).confidence;
    const fumbled = SentinelEngine.observe(fixture(), 'fumble', 0).confidence;
    expect(fumbled).toBeGreaterThan(dwelled);
  });

  it('reaches the arming threshold faster on repeated break-verbs than on dwell', () => {
    // The S2 LAN contract: spamming one verb (repeat) reads louder than the
    // passive dwell clock, so alternating verbs genuinely holds the read down.
    const afterRepeats = feed(fixture(), 'repeat', 4);
    const afterDwells = feed(fixture(), 'dwell', 4);
    expect(afterRepeats.confidence).toBeGreaterThan(afterDwells.confidence);
  });
});

describe('SentinelEngine.observe — arming', () => {
  it('arms exactly one countermeasure the tick confidence hits the threshold', () => {
    const primed = fixture({ confidence: ARM_THRESHOLD - TELL_WEIGHT.dwell });
    const armed = SentinelEngine.observe(primed, 'dwell', 5);
    expect(armed.armed).not.toBeNull();
    expect(armed.telegraphedAtTick).toBe(5);
    // A further tell does not re-arm or move the telegraph.
    const again = SentinelEngine.observe(armed, 'dwell', 6);
    expect(again.telegraphedAtTick).toBe(5);
  });

  it('does not arm while still cooling down', () => {
    const cooling = fixture({
      confidence: ARM_THRESHOLD - TELL_WEIGHT.fumble,
      cooldownUntilTick: 50,
    });
    const s = SentinelEngine.observe(cooling, 'fumble', 10);
    expect(s.confidence).toBe(ARM_THRESHOLD);
    expect(s.armed).toBeNull();
  });

  it('aims the countermeasure at the dominant tell', () => {
    expect(SentinelEngine.chooseCountermeasure({ dwell: 9, fumble: 0, repeat: 0, noisy: 0 })).toBe('trace_surge');
    expect(SentinelEngine.chooseCountermeasure({ dwell: 0, fumble: 9, repeat: 0, noisy: 0 })).toBe('re_cipher');
    expect(SentinelEngine.chooseCountermeasure({ dwell: 0, fumble: 0, repeat: 9, noisy: 0 })).toBe('lock_harden');
    expect(SentinelEngine.chooseCountermeasure({ dwell: 0, fumble: 0, repeat: 0, noisy: 9 })).toBe('tool_jam');
  });

  it('resolves a tie toward the behavioural tell, not dwell', () => {
    expect(SentinelEngine.chooseCountermeasure({ dwell: 5, fumble: 5, repeat: 0, noisy: 0 })).toBe('re_cipher');
  });
});

describe('SentinelEngine.observe — blind spot', () => {
  it('swallows the first arm, then behaves normally', () => {
    const blind = fixture({
      confidence: ARM_THRESHOLD - TELL_WEIGHT.dwell,
      blindSpot: true,
    });
    const first = SentinelEngine.observe(blind, 'dwell', 3);
    expect(first.armed).toBeNull(); // suppressed
    expect(first.firstArmSuppressed).toBe(true);
    expect(first.confidence).toBe(POST_FIRE_CONFIDENCE);

    // Climb again past cooldown — this time it arms.
    const climbed = feed(
      { ...first, cooldownUntilTick: 0 },
      'dwell',
      Math.ceil(ARM_THRESHOLD / TELL_WEIGHT.dwell),
    );
    expect(climbed.armed).not.toBeNull();
  });
});

describe('SentinelEngine.readyToFire / fire', () => {
  it('respects the telegraph delay before firing', () => {
    const armed = fixture({ armed: 'trace_surge', telegraphedAtTick: 10, confidence: ARM_THRESHOLD });
    expect(SentinelEngine.readyToFire(armed, 10)).toBe(false);
    expect(SentinelEngine.readyToFire(armed, 10 + TELEGRAPH_TICKS)).toBe(true);
  });

  it('returns the armed measure and resets to a post-fire cooldown', () => {
    const armed = fixture({ armed: 'lock_harden', telegraphedAtTick: 10, confidence: ARM_THRESHOLD });
    const { state, measure } = SentinelEngine.fire(armed, 12);
    expect(measure).toBe('lock_harden');
    expect(state.armed).toBeNull();
    expect(state.confidence).toBe(POST_FIRE_CONFIDENCE);
    expect(state.cooldownUntilTick).toBe(12 + COOLDOWN_TICKS);
  });
});

describe('SentinelEngine.disrupt', () => {
  it('drops confidence and disarms, harder for a higher tool version', () => {
    const armed = fixture({ armed: 'tool_jam', telegraphedAtTick: 4, confidence: ARM_THRESHOLD });
    const v1 = SentinelEngine.disrupt(armed, 1, 0);
    const v2 = SentinelEngine.disrupt(armed, 2, 0);
    expect(v1.armed).toBeNull();
    expect(v1.confidence).toBeLessThan(ARM_THRESHOLD);
    expect(v2.confidence).toBeLessThan(v1.confidence); // v2 blinds harder
    expect(v1.confidence).toBeGreaterThanOrEqual(0);
  });

  it('never drives confidence below zero', () => {
    const low = fixture({ confidence: 5 });
    expect(SentinelEngine.disrupt(low, 3, 0).confidence).toBe(0);
  });

  it('starts a redeploy cooldown that canDisrupt respects', () => {
    const s = fixture({ confidence: 80 });
    expect(SentinelEngine.canDisrupt(s, 0)).toBe(true);
    const after = SentinelEngine.disrupt(s, 1, 100);
    expect(after.disruptCooldownUntil).toBeGreaterThan(100);
    expect(SentinelEngine.canDisrupt(after, 100)).toBe(false);
    expect(SentinelEngine.canDisrupt(after, after.disruptCooldownUntil)).toBe(true);
  });
});
