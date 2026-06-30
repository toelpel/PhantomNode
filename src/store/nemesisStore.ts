import { create } from 'zustand';

/**
 * GHOST_7 — the adaptive nemesis. Tracks the player's bounce-route patterns
 * over time. Engine code in `engine/Nemesis.ts` reads this state to schedule
 * mail, counter-strikes, and the S1 finale acceptance callback.
 */
interface NemesisState {
  hopHistogram: Record<string, number>;
  observedHacks: number;
  hostility: number; // 0..100

  // Ladder flags — once true, stay true (one-way story progression).
  contacted: boolean;        // stage 3
  mockedAt7: boolean;        // stage 7
  retaliated: boolean;       // stage 12 (legacy name; first counter-strike)
  patchedAt18: boolean;      // stage 18 (second counter-strike)
  endgameAt25: boolean;      // stage 25 (S1 hook mail)
  mockedFinale: boolean;     // fires when m-S1-finale is accepted

  counterStrike: {
    active: boolean;
    disabledSoftwareId: string | null;
    untilTick: number;
  };

  /**
   * One-shot trace multiplier consumed on the next startHack. Granted when
   * the player accepts the "route" variant of GhostInterrupt.
   */
  pendingNextSessionTraceMult: number | null;

  observeHack: (route: string[]) => void;
  setStage: (flag: NemesisFlag) => void;
  startCounter: (softwareId: string, untilTick: number) => void;
  clearCounter: () => void;
  topHops: (n?: number) => string[];
  setPendingTraceMult: (mult: number) => void;
  consumePendingTraceMult: () => number | null;
  reset: () => void;
}

export type NemesisFlag =
  | 'contacted'
  | 'mockedAt7'
  | 'retaliated'
  | 'patchedAt18'
  | 'endgameAt25'
  | 'mockedFinale';

const INITIAL_COUNTER = {
  active: false,
  disabledSoftwareId: null,
  untilTick: 0,
};

export const useNemesisStore = create<NemesisState>((set, get) => ({
  hopHistogram: {},
  observedHacks: 0,
  hostility: 0,
  contacted: false,
  mockedAt7: false,
  retaliated: false,
  patchedAt18: false,
  endgameAt25: false,
  mockedFinale: false,
  counterStrike: { ...INITIAL_COUNTER },
  pendingNextSessionTraceMult: null,

  observeHack: (route) =>
    set((s) => {
      const next = { ...s.hopHistogram };
      route.forEach((id) => {
        if (id === 'gateway') return;
        next[id] = (next[id] ?? 0) + 1;
      });
      // Hostility climbs faster with concentrated bounce patterns.
      const counts = Object.values(next);
      const concentration =
        counts.reduce((acc, c) => acc + (c > 2 ? c * 2 : c), 0) /
        Math.max(1, counts.length);
      const dHostility = 2 + Math.min(8, concentration / 4);
      return {
        hopHistogram: next,
        observedHacks: s.observedHacks + 1,
        hostility: Math.min(100, s.hostility + dHostility),
      };
    }),

  setStage: (flag) => set({ [flag]: true } as Partial<NemesisState>),

  startCounter: (softwareId, untilTick) =>
    set({
      counterStrike: { active: true, disabledSoftwareId: softwareId, untilTick },
    }),

  clearCounter: () => set({ counterStrike: { ...INITIAL_COUNTER } }),

  topHops: (n = 3) =>
    Object.entries(get().hopHistogram)
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([id]) => id),

  setPendingTraceMult: (mult) => set({ pendingNextSessionTraceMult: mult }),
  consumePendingTraceMult: () => {
    const v = get().pendingNextSessionTraceMult;
    if (v !== null) set({ pendingNextSessionTraceMult: null });
    return v;
  },

  reset: () =>
    set({
      hopHistogram: {},
      observedHacks: 0,
      hostility: 0,
      contacted: false,
      mockedAt7: false,
      retaliated: false,
      patchedAt18: false,
      endgameAt25: false,
      mockedFinale: false,
      counterStrike: { ...INITIAL_COUNTER },
      pendingNextSessionTraceMult: null,
    }),
}));
