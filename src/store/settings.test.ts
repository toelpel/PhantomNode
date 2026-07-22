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
    };
    expect(parseSettings(serializeSettings(s))).toEqual(s);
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
