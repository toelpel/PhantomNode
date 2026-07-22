/**
 * Playback state for the tracker.
 *
 * Own store, own domain (House Rules). The reducers here are pure over state
 * and **never touch the audio graph** — the app reacts to store changes and
 * calls `MusicEngine`. That separation is what makes the interesting parts
 * (the shuffle bag, the queue, refusing a stale track) testable without an
 * AudioContext.
 *
 * Playback state is deliberately NOT persisted. It is session state, the same
 * posture the IRC log takes: reloading a save should not silently start playing
 * music at you.
 */

import { create } from 'zustand';

export type RepeatMode = 'off' | 'one' | 'all';

interface MusicState {
  /** Currently loaded track, playing or paused. */
  currentTrackId: string | null;
  playing: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  /**
   * The shuffle bag: ids not yet played this cycle.
   *
   * A bag rather than a dice roll. Random selection replays the same track
   * three times in an evening and hides another for an hour; a bag guarantees
   * every track plays once before any repeats, which is what people actually
   * mean when they say shuffle.
   */
  bag: string[];
  /** Most recent id, so a refilled bag never hands back what just played. */
  lastPlayedId: string | null;

  select: (id: string) => void;
  setPlaying: (v: boolean) => void;
  togglePlay: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  /** Advance. `available` is the playable library, in catalogue order. */
  next: (available: readonly string[], opts?: { auto?: boolean }) => string | null;
  prev: (available: readonly string[]) => string | null;
  /** Drop a track that is no longer playable (card removed, identity reset). */
  ensurePlayable: (available: readonly string[]) => void;
  reset: () => void;
}

/** Fisher–Yates on a copy. Deliberately unseeded — shuffle should surprise. */
function shuffled(ids: readonly string[]): string[] {
  const out = [...ids];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Refill the bag, avoiding an immediate repeat across the boundary.
 *
 * Without this the last track of one cycle and the first of the next can be
 * the same, which is exactly the thing a bag exists to prevent — and it is the
 * moment a listener notices.
 */
function refill(available: readonly string[], lastPlayedId: string | null): string[] {
  const bag = shuffled(available);
  if (bag.length > 1 && lastPlayedId && bag[bag.length - 1] === lastPlayedId) {
    const swapWith = Math.floor(Math.random() * (bag.length - 1));
    [bag[bag.length - 1], bag[swapWith]] = [bag[swapWith]!, bag[bag.length - 1]!];
  }
  return bag;
}

export const useMusicStore = create<MusicState>((set, get) => ({
  currentTrackId: null,
  playing: false,
  shuffle: false,
  repeat: 'all',
  bag: [],
  lastPlayedId: null,

  select: (id) => set({ currentTrackId: id, lastPlayedId: id, playing: true }),

  setPlaying: (v) => set({ playing: v }),

  togglePlay: () => set((s) => ({ playing: !s.playing })),

  toggleShuffle: () =>
    set((s) => ({ shuffle: !s.shuffle, bag: s.shuffle ? [] : s.bag })),

  cycleRepeat: () =>
    set((s) => ({
      repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off',
    })),

  next: (available, opts) => {
    if (available.length === 0) {
      set({ currentTrackId: null, playing: false });
      return null;
    }
    const s = get();

    // Repeat-one only holds on an *automatic* advance. Pressing next is an
    // explicit request to hear something else, and honouring repeat there
    // would look like a broken button.
    if (opts?.auto && s.repeat === 'one' && s.currentTrackId) {
      return s.currentTrackId;
    }

    if (s.shuffle) {
      let bag = s.bag.filter((id) => available.includes(id));
      if (bag.length === 0) bag = refill(available, s.currentTrackId);
      const id = bag.pop()!;
      set({ bag, currentTrackId: id, lastPlayedId: id, playing: true });
      return id;
    }

    const idx = s.currentTrackId ? available.indexOf(s.currentTrackId) : -1;
    const atEnd = idx === available.length - 1;
    // Reaching the end with repeat off stops rather than wrapping — the
    // difference between "off" and "all" has to be audible somewhere.
    if (opts?.auto && atEnd && s.repeat === 'off') {
      set({ playing: false });
      return null;
    }
    const id = available[(idx + 1 + available.length) % available.length]!;
    set({ currentTrackId: id, lastPlayedId: id, playing: true });
    return id;
  },

  prev: (available) => {
    if (available.length === 0) return null;
    const s = get();
    const idx = s.currentTrackId ? available.indexOf(s.currentTrackId) : 0;
    const id = available[(idx - 1 + available.length) % available.length]!;
    set({ currentTrackId: id, lastPlayedId: id, playing: true });
    return id;
  },

  ensurePlayable: (available) => {
    const { currentTrackId } = get();
    if (currentTrackId && !available.includes(currentTrackId)) {
      set({ currentTrackId: null, playing: false, bag: [] });
    }
  },

  reset: () =>
    set({
      currentTrackId: null,
      playing: false,
      shuffle: false,
      repeat: 'all',
      bag: [],
      lastPlayedId: null,
    }),
}));
