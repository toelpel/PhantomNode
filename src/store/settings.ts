// Global settings — persisted independently of save slots under a dedicated
// localStorage key. This module is deliberately React-free: it holds the pure
// serialization/persistence helpers and the ONE shared reduced-motion accessor
// that animation components consult (replacing their ad-hoc matchMedia checks).
//
// The live settings values are owned by uiStore (one store per domain). This
// module mirrors the persisted subset and exposes a module-level snapshot so
// non-React callers (engines, the reducedMotion accessor) can read the current
// value without subscribing to the store.

import { defaultStorage } from '../engine/storage';

export const SETTINGS_KEY = 'phantomnode_settings_v1';

export type GameSpeed = 1 | 2 | 4;

export interface Settings {
  crtEnabled: boolean;
  reducedMotion: boolean;
  masterVolume: number; // 0..1
  muted: boolean;
  /**
   * Soundtrack level, independent of the SFX master. Turning the music down
   * must never quieten the trace alarm, which is why it is its own axis.
   */
  musicVolume: number; // 0..1
  musicMuted: boolean;
  defaultSpeed: GameSpeed;
  /** Vibration feedback on key beats (mobile / capable devices). */
  hapticsEnabled: boolean;
  /**
   * Screen effects — the shell's easter-egg cues.
   *
   * Its own axis, deliberately independent of `reducedMotion`: a player who is
   * fine with motion but does not want the tube wobbling should not have to
   * turn off every animation in the game to say so. Off suppresses the visual
   * and leaves every text response, and every consequence, exactly as it was.
   */
  screenEffects: boolean;
  /**
   * The Cold Approach — the expert path onto a target. Off by default and
   * never required: it adds a door, it does not change the one that is already
   * there. Its own axis rather than a difficulty setting, because wanting to
   * enumerate a host by hand is a taste, not a skill bracket.
   */
  coldApproach: boolean;
}

/**
 * OS-level reduced-motion preference. Guarded for non-browser (test / SSR)
 * environments where matchMedia is absent.
 */
export function osPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function coerceSpeed(v: unknown): GameSpeed {
  return v === 2 || v === 4 ? v : 1;
}

/** Settings for a fresh install — reduced-motion follows the OS preference. */
export function defaultSettings(): Settings {
  const rm = osPrefersReducedMotion();
  return {
    crtEnabled: !rm,
    reducedMotion: rm,
    masterVolume: 0.8,
    muted: false,
    // Music starts below the SFX bed — a soundtrack that shouts over the trace
    // alarm on first boot is a soundtrack people switch off.
    musicVolume: 0.55,
    musicMuted: false,
    defaultSpeed: 1,
    hapticsEnabled: true,
    // Follows reduced motion on a fresh install, then diverges the moment the
    // player touches either one.
    screenEffects: !rm,
    // Opt-in. A player who never turns it on plays exactly the game they
    // already had.
    coldApproach: false,
  };
}

/**
 * Pure parse of a persisted JSON string into a fully-populated Settings, with
 * every field defaulted + coerced. Never throws. Exported for the round-trip
 * test.
 */
export function parseSettings(raw: string | null): Settings {
  const base = defaultSettings();
  if (!raw) return base;
  try {
    const obj = JSON.parse(raw) as Partial<Settings>;
    if (!obj || typeof obj !== 'object') return base;
    return {
      crtEnabled:
        typeof obj.crtEnabled === 'boolean' ? obj.crtEnabled : base.crtEnabled,
      reducedMotion:
        typeof obj.reducedMotion === 'boolean'
          ? obj.reducedMotion
          : base.reducedMotion,
      masterVolume:
        typeof obj.masterVolume === 'number'
          ? clamp01(obj.masterVolume)
          : base.masterVolume,
      muted: typeof obj.muted === 'boolean' ? obj.muted : base.muted,
      musicVolume:
        typeof obj.musicVolume === 'number'
          ? clamp01(obj.musicVolume)
          : base.musicVolume,
      musicMuted:
        typeof obj.musicMuted === 'boolean' ? obj.musicMuted : base.musicMuted,
      defaultSpeed: coerceSpeed(obj.defaultSpeed),
      hapticsEnabled:
        typeof obj.hapticsEnabled === 'boolean'
          ? obj.hapticsEnabled
          : base.hapticsEnabled,
      screenEffects:
        typeof obj.screenEffects === 'boolean'
          ? obj.screenEffects
          : base.screenEffects,
      coldApproach:
        typeof obj.coldApproach === 'boolean'
          ? obj.coldApproach
          : base.coldApproach,
    };
  } catch {
    return base;
  }
}

/** Pure serialize — exported for the round-trip test. */
export function serializeSettings(s: Settings): string {
  return JSON.stringify({
    crtEnabled: s.crtEnabled,
    reducedMotion: s.reducedMotion,
    masterVolume: s.masterVolume,
    muted: s.muted,
    musicVolume: s.musicVolume,
    musicMuted: s.musicMuted,
    defaultSpeed: s.defaultSpeed,
    hapticsEnabled: s.hapticsEnabled,
    screenEffects: s.screenEffects,
    coldApproach: s.coldApproach,
  });
}

export function loadSettings(): Settings {
  return parseSettings(defaultStorage().getItem(SETTINGS_KEY));
}

export function saveSettings(s: Settings): void {
  try {
    defaultStorage().setItem(SETTINGS_KEY, serializeSettings(s));
  } catch {
    /* storage full / unavailable — settings just won't persist this session */
  }
}

// ── Shared reduced-motion accessor ───────────────────────────────────────────
// Animation components (Wordmark, Sigil, LogDeleter, GhostInterrupt) call
// `reducedMotion()` instead of poking matchMedia themselves. uiStore keeps this
// snapshot in sync whenever the setting changes so non-React callers stay
// consistent with the live store value.

let reducedMotionSnapshot = osPrefersReducedMotion();

/** True when animations should be skipped/shortened. */
export function reducedMotion(): boolean {
  return reducedMotionSnapshot;
}

/** uiStore calls this to keep the module snapshot aligned with store state. */
export function setReducedMotionSnapshot(v: boolean): void {
  reducedMotionSnapshot = v;
}

/** Read the persisted/current default game speed for new sessions. */
let defaultSpeedSnapshot: GameSpeed = 1;

export function getDefaultSpeed(): GameSpeed {
  return defaultSpeedSnapshot;
}

export function setDefaultSpeedSnapshot(v: GameSpeed): void {
  defaultSpeedSnapshot = v;
}

// ── Shared haptics accessor ──────────────────────────────────────────────────
// The Haptics engine reads this snapshot (no store subscription) so it can fire
// vibration from anywhere. uiStore keeps it in sync with the live setting.
let hapticsSnapshot = true;

export function hapticsEnabled(): boolean {
  return hapticsSnapshot;
}

export function setHapticsSnapshot(v: boolean): void {
  hapticsSnapshot = v;
}

// ── Shared screen-effects accessor ───────────────────────────────────────────
// `FxEngine` is pure and the FX layer is not always mounted where a store
// subscription is convenient, so the setting is mirrored here the same way
// reduced motion is. uiStore keeps it aligned.
let screenEffectsSnapshot = true;

/** True when the shell's easter-egg cues are allowed to draw. */
export function screenEffectsEnabled(): boolean {
  return screenEffectsSnapshot;
}

export function setScreenEffectsSnapshot(v: boolean): void {
  screenEffectsSnapshot = v;
}
