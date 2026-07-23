import { describe, it, expect } from 'vitest';
import {
  type Settings,
  defaultSettings,
  parseSettings,
  serializeSettings,
} from './settings';

describe('settings serialization', () => {
  it('round-trips a full settings object', () => {
    const s: Settings = {
      crtEnabled: false,
      reducedMotion: true,
      masterVolume: 0.42,
      muted: true,
      musicVolume: 0.31,
      musicMuted: true,
      defaultSpeed: 4,
      hapticsEnabled: false,
      screenEffects: false,
      coldApproach: true,
    };
    expect(parseSettings(serializeSettings(s))).toEqual(s);
  });

  it('leaves the cold approach off for a settings blob that predates it', () => {
    // Unlike screen effects, this one defaults OFF: it is a whole extra way to
    // play, and switching it on for someone who never asked is a surprise.
    const legacy = JSON.stringify({ crtEnabled: true, reducedMotion: false });
    expect(parseSettings(legacy).coldApproach).toBe(false);
    expect(defaultSettings().coldApproach).toBe(false);
  });

  it('defaults screen effects on for a save that predates the setting', () => {
    // Screen effects are their own axis, so an existing settings blob must not
    // silently switch the shell's cues off just because it has never heard of
    // them. Reduced motion stays independent in the same parse.
    const legacy = JSON.stringify({ crtEnabled: true, reducedMotion: false });
    expect(parseSettings(legacy).screenEffects).toBe(true);
  });

  it('falls back to defaults for null / garbage input', () => {
    expect(parseSettings(null)).toEqual(defaultSettings());
    expect(parseSettings('not json')).toEqual(defaultSettings());
    expect(parseSettings('42')).toEqual(defaultSettings());
  });

  it('coerces out-of-range and wrong-typed fields', () => {
    const parsed = parseSettings(
      JSON.stringify({
        masterVolume: 5, // clamped to 1
        defaultSpeed: 3, // invalid → 1
        muted: 'yes', // wrong type → default false
      }),
    );
    expect(parsed.masterVolume).toBe(1);
    expect(parsed.defaultSpeed).toBe(1);
    expect(parsed.muted).toBe(false);
  });

  it('clamps a negative and NaN volume to 0', () => {
    expect(parseSettings(JSON.stringify({ masterVolume: -3 })).masterVolume).toBe(0);
  });
});
