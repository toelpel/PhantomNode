import { describe, it, expect } from 'vitest';
import { spreadPan } from './SoundFontRenderer';
import { profileForTier } from './SoundcardEngine';

/**
 * `spreadPan` is the pure half of the stereo story — the impure synth around it
 * is untested by design, but the one decision that makes a top-tier card sound
 * wider than the one below it is asserted here without an audio context.
 */
describe('spreadPan', () => {
  const wave16 = profileForTier(2)!; // mono
  const wave32 = profileForTier(3)!; // stereo, authored width
  const aura64 = profileForTier(4)!; // stereo, wide

  it('collapses everything to centre on a mono card', () => {
    for (const pan of [0, 32, 64, 96, 127]) {
      expect(spreadPan(pan, wave16)).toBe(64);
    }
  });

  it('leaves centre at centre on any card', () => {
    expect(spreadPan(64, wave32)).toBe(64);
    expect(spreadPan(64, aura64)).toBe(64);
  });

  it('keeps the authored pan at unit width', () => {
    // WAVE-32 is stereoWidth 1 — the authored value passes straight through.
    expect(spreadPan(96, wave32)).toBe(96);
    expect(spreadPan(32, wave32)).toBe(32);
  });

  it('pushes the field further out on the wide card', () => {
    // A note authored right-of-centre lands further right on the AURA-64 than
    // on the WAVE-32; a left-of-centre note further left. This is the tier-4
    // step you are meant to hear.
    expect(spreadPan(96, aura64)).toBeGreaterThan(spreadPan(96, wave32));
    expect(spreadPan(32, aura64)).toBeLessThan(spreadPan(32, wave32));
  });

  it('never leaves the MIDI pan range even at full spread', () => {
    for (const pan of [0, 1, 20, 64, 100, 126, 127]) {
      const v = spreadPan(pan, aura64);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(127);
    }
  });

  it('is symmetric about centre', () => {
    // Equal distances left and right stay equal after widening.
    const right = spreadPan(64 + 20, aura64) - 64;
    const left = 64 - spreadPan(64 - 20, aura64);
    expect(right).toBe(left);
  });
});
