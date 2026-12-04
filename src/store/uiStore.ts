import { create } from 'zustand';
import { SoundEngine } from '../engine/SoundEngine';
import { Haptics } from '../engine/Haptics';
// gameStore imports this store too — the cycle is safe because both sides only
// reach across inside action bodies (never at module load), so the live binding
// is resolved by call time. We read only the in-game clock, to stamp notices.
import { useGameStore } from './gameStore';
import {
  type GameSpeed,
  type Settings,
  loadSettings,
  saveSettings,
  setDefaultSpeedSnapshot,
  setHapticsSnapshot,
  setReducedMotionSnapshot,
  setScreenEffectsSnapshot,
} from './settings';

export type ToastKind = 'info' | 'success' | 'warning' | 'achievement' | 'event';

export interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  body?: string;
  ttl: number; // ms remaining
}

/**
 * A toast, kept after it has faded. Toasts are the *transient* surface — short
 * on purpose, so a live hack is never buried under a stack of them — but that
 * made them unreadable if you looked away for a second. Every toast is mirrored
 * into this session log so the Notifications app (`notifications.exe`) can hold
 * the full history: read it once in the corner of your eye, re-read it later at
 * your own pace. Ephemeral like the IRC relay — not written to a save slot.
 */
export interface NotificationEntry {
  id: string;
  kind: ToastKind;
  title: string;
  body?: string;
  /** In-game tick the notice fired on — the game's native clock. */
  tick: number;
  /** Cleared to true the moment the Notifications app is on screen. */
  seen: boolean;
}

/** How many notices the log holds before the oldest fall off. */
const NOTE_CAP = 80;

interface UIState {
  toasts: Toast[];
  /** Durable session history of every toast — see NotificationEntry. */
  notifications: NotificationEntry[];
  achievements: string[];
  showHotkeys: boolean;
  /**
   * The Field Manual overlay. A full-screen documentation surface reachable
   * from the Start Menu, the Pause Menu, the Hotkeys overlay and the mobile
   * More view. Not a windowed app — it sits above every screen (menu/boot/
   * playing) so the same URL works before, during and after a run.
   */
  manualOpen: boolean;
  /** Section slug the manual last landed on — persisted only in-memory. */
  manualSection: string;
  /**
   * A contract card asked the mail client to open the reply for this mission.
   * One-shot: the mail client consumes and clears it. `nonce` lets the same
   * mission be requested twice in a row.
   */
  deliveryRequest: { missionId: string; nonce: number } | null;

  // ── Settings (persisted under phantomnode_settings_v1, not save slots) ──────
  crtEnabled: boolean;
  reducedMotion: boolean;
  masterVolume: number; // 0..1
  muted: boolean;
  /** Soundtrack level — its own axis so music never masks the trace alarm. */
  musicVolume: number; // 0..1
  musicMuted: boolean;
  defaultSpeed: GameSpeed;
  hapticsEnabled: boolean;
  /** The shell's easter-egg cues may draw. Independent of reduced motion. */
  screenEffects: boolean;
  /** The expert path onto a target is available. Opt-in, never required. */
  coldApproach: boolean;

  // Shared open flag — the pause-menu slice (#17) reuses this same contract to
  // surface the single global SettingsPanel.
  settingsOpen: boolean;

  /** Server id whose phishing overlay is open (null = closed). */
  phishingTargetId: string | null;

  /** Server id whose cold-approach image is open (null = closed). */
  coldTargetId: string | null;

  pushToast: (t: Omit<Toast, 'id' | 'ttl'> & { ttl?: number }) => void;
  removeToast: (id: string) => void;
  tickToasts: (deltaMs: number) => void;
  /** Mark the whole notification log read — called while the app is on screen. */
  markNotificationsSeen: () => void;
  /** Drop a single notice from the log. */
  dismissNotification: (id: string) => void;
  /** Empty the notification log. */
  clearNotifications: () => void;
  unlockAchievement: (id: string, title: string, body?: string) => boolean;
  toggleHotkeys: () => void;

  openManual: (section?: string) => void;
  requestDelivery: (missionId: string) => void;
  clearDeliveryRequest: () => void;
  closeManual: () => void;
  setManualSection: (section: string) => void;

  toggleCrt: () => void;
  setReducedMotion: (v: boolean) => void;
  setMasterVolume: (v: number) => void;
  setMuted: (v: boolean) => void;
  setMusicVolume: (v: number) => void;
  setMusicMuted: (v: boolean) => void;
  setDefaultSpeed: (v: GameSpeed) => void;
  setHapticsEnabled: (v: boolean) => void;
  setScreenEffects: (v: boolean) => void;
  setColdApproach: (v: boolean) => void;

  openSettings: () => void;
  closeSettings: () => void;

  openPhishing: (serverId: string) => void;
  closePhishing: () => void;

  openCold: (serverId: string) => void;
  closeCold: () => void;

  /** Apply the persisted settings to the audio engine + reduced-motion snapshot. */
  applySettings: () => void;

  resetUI: () => void;
}

let SEQ = 0;

// Load persisted settings once at module init so the store starts with the
// user's saved preferences (falls back to OS-derived defaults on first run).
const INITIAL: Settings = loadSettings();
// Keep the module-level snapshots aligned with the initial store values so the
// shared accessors are correct before applySettings() runs on boot.
setReducedMotionSnapshot(INITIAL.reducedMotion);
setDefaultSpeedSnapshot(INITIAL.defaultSpeed);
setHapticsSnapshot(INITIAL.hapticsEnabled);
setScreenEffectsSnapshot(INITIAL.screenEffects);

let deliveryNonce = 0;

export const useUIStore = create<UIState>((set, get) => {
  const persist = () => {
    const s = get();
    saveSettings({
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
  };

  return {
    toasts: [],
    notifications: [],
    achievements: [],
    showHotkeys: false,
    manualOpen: false,
    manualSection: 'intro',
    deliveryRequest: null,

    crtEnabled: INITIAL.crtEnabled,
    reducedMotion: INITIAL.reducedMotion,
    masterVolume: INITIAL.masterVolume,
    muted: INITIAL.muted,
    musicVolume: INITIAL.musicVolume,
    musicMuted: INITIAL.musicMuted,
    defaultSpeed: INITIAL.defaultSpeed,
    hapticsEnabled: INITIAL.hapticsEnabled,
    screenEffects: INITIAL.screenEffects,
    coldApproach: INITIAL.coldApproach,
    settingsOpen: false,
    phishingTargetId: null,
    coldTargetId: null,

    pushToast: (t) => {
      const seq = ++SEQ;
      const id = `toast-${seq}`;
      // Stamp with the in-game clock so the log reads in the game's own time.
      const tick = useGameStore.getState().clock.tick;
      set((s) => ({
        toasts: [
          ...s.toasts.slice(-4),
          { id, kind: t.kind, title: t.title, body: t.body, ttl: t.ttl ?? 5000 },
        ],
        // Mirror into the durable log. The toast fades on its ttl; this entry
        // stays until the ring fills or the player clears it.
        notifications: [
          ...s.notifications,
          {
            id: `note-${seq}`,
            kind: t.kind,
            title: t.title,
            body: t.body,
            tick,
            seen: false,
          },
        ].slice(-NOTE_CAP),
      }));
    },

    removeToast: (id) =>
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

    tickToasts: (deltaMs) =>
      set((s) => ({
        toasts: s.toasts
          .map((t) => ({ ...t, ttl: t.ttl - deltaMs }))
          .filter((t) => t.ttl > 0),
      })),

    markNotificationsSeen: () =>
      set((s) =>
        s.notifications.some((n) => !n.seen)
          ? { notifications: s.notifications.map((n) => ({ ...n, seen: true })) }
          : s,
      ),

    dismissNotification: (id) =>
      set((s) => ({
        notifications: s.notifications.filter((n) => n.id !== id),
      })),

    clearNotifications: () => set({ notifications: [] }),

    unlockAchievement: (id, title, body) => {
      if (get().achievements.includes(id)) return false;
      set((s) => ({ achievements: [...s.achievements, id] }));
      get().pushToast({
        kind: 'achievement',
        title: `ACHIEVEMENT — ${title}`,
        body,
        ttl: 6500,
      });
      return true;
    },

    toggleHotkeys: () => set((s) => ({ showHotkeys: !s.showHotkeys })),

    openManual: (section) =>
      set((s) => ({
        manualOpen: true,
        manualSection: section ?? s.manualSection,
      })),
    closeManual: () => set({ manualOpen: false }),
    requestDelivery: (missionId) =>
      // Monotonic for the life of the page — NOT derived from the previous
      // request, which the mail client has usually cleared by now; restarting
      // at 1 would look like a request it had already handled.
      set({ deliveryRequest: { missionId, nonce: ++deliveryNonce } }),
    clearDeliveryRequest: () => set({ deliveryRequest: null }),
    setManualSection: (section) => set({ manualSection: section }),

    toggleCrt: () => {
      set((s) => ({ crtEnabled: !s.crtEnabled }));
      persist();
    },

    setReducedMotion: (v) => {
      set({ reducedMotion: v });
      setReducedMotionSnapshot(v);
      persist();
    },

    setMasterVolume: (v) => {
      const vol = Math.max(0, Math.min(1, v));
      set({ masterVolume: vol });
      SoundEngine.setMasterVolume(vol);
      persist();
    },

    setMusicVolume: (v) => {
      const vol = Math.max(0, Math.min(1, v));
      set({ musicVolume: vol });
      SoundEngine.setMusicVolume(vol);
      persist();
    },

    setMusicMuted: (v) => {
      set({ musicMuted: v });
      SoundEngine.setMusicMuted(v);
      persist();
    },

    setMuted: (v) => {
      set({ muted: v });
      SoundEngine.setMuted(v);
      persist();
    },

    setDefaultSpeed: (v) => {
      set({ defaultSpeed: v });
      setDefaultSpeedSnapshot(v);
      persist();
    },

    setHapticsEnabled: (v) => {
      set({ hapticsEnabled: v });
      setHapticsSnapshot(v);
      if (v) Haptics.tick(); // confirm the toggle with a buzz
      persist();
    },

    setScreenEffects: (v) => {
      set({ screenEffects: v });
      setScreenEffectsSnapshot(v);
      persist();
    },

    setColdApproach: (v) => {
      set({ coldApproach: v });
      // Turning it off closes anything already open, so the toggle is a real
      // off switch rather than a promise about the next target.
      if (!v) set({ coldTargetId: null });
      // A setting that silently adds one button to a panel three clicks away is
      // a setting nobody finds. Say where it turned up.
      if (v) {
        get().pushToast({
          kind: 'info',
          title: 'COLD APPROACH ARMED',
          body: 'Pick a target on the NetMap — [ ENUM ] sits next to [ PHISH ]. No trace runs while you read.',
          ttl: 8000,
        });
      }
      persist();
    },

    openSettings: () => set({ settingsOpen: true }),
    closeSettings: () => set({ settingsOpen: false }),

    openPhishing: (serverId) => set({ phishingTargetId: serverId }),
    closePhishing: () => set({ phishingTargetId: null }),

    openCold: (serverId) => set({ coldTargetId: serverId }),
    closeCold: () => set({ coldTargetId: null }),

    applySettings: () => {
      const s = get();
      SoundEngine.setMasterVolume(s.masterVolume);
      SoundEngine.setMuted(s.muted);
      SoundEngine.setMusicVolume(s.musicVolume);
      SoundEngine.setMusicMuted(s.musicMuted);
      setReducedMotionSnapshot(s.reducedMotion);
      setDefaultSpeedSnapshot(s.defaultSpeed);
      setHapticsSnapshot(s.hapticsEnabled);
      setScreenEffectsSnapshot(s.screenEffects);
    },

    resetUI: () =>
      set((s) => ({
        toasts: [],
        notifications: [],
        achievements: [],
        showHotkeys: false,
        manualOpen: false,
        manualSection: 'intro',
        deliveryRequest: null,
        settingsOpen: false,
        phishingTargetId: null,
        coldTargetId: null,
        // Keep every accessibility/preference setting across identity resets —
        // these are user preferences, not game state.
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
      })),
  };
});
