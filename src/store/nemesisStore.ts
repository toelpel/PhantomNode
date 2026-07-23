import { create } from 'zustand';

/**
 * GHOST_7 — the adaptive nemesis. Tracks the player's bounce-route patterns
 * over time. Engine code in `engine/Nemesis.ts` reads this state to schedule
 * mail, counter-strikes, and the S1 finale acceptance callback.
 */
interface NemesisState {
  hopHistogram: Record<string, number>;
  /**
   * How often each *leg* of a route has been used, keyed by `linkKey(a, b)`.
   * Pure telemetry for the NetMap — the trace penalty is driven by the node
   * histogram above, not by this. It exists so the player can see which
   * stretches of wire they keep re-treading and plan a fresh path.
   */
  linkHistogram: Record<string, number>;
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

  /**
   * A ward is engraved on the gateway floor — the shell's `elbereth` egg. The
   * next intrusion turns around, once.
   *
   * Deliberately does NOT touch `observedHacks` or any ladder flag: she gets to
   * skip a visit, not a beat. Skipping story would make a joke into a way of
   * missing content, which is the opposite of the point.
   */
  wardActive: boolean;
  raiseWard: () => void;
  /** Spend the ward. Returns true when one was there to spend. */
  consumeWard: () => boolean;

  /**
   * Record a completed run. `maskedHops` ran under another operator's cover
   * traffic — the wire still shows the leg, but the FSB fingerprinted THEIR
   * session, so those hops take no wear. See engine/AgentEngine.
   */
  observeHack: (route: string[], maskedHops?: string[]) => void;
  /** Raise hostility without logging a hack — see the implementation note. */
  provoke: (amount: number) => void;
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

/**
 * A hop the player has leaned on this many times is "monitored" — the FSB
 * traffic team (and GHOST_7) fingerprint it, so routing through it speeds the
 * trace. Forces route variation instead of one memorised bounce path.
 */
export const MONITOR_THRESHOLD = 3;
const PER_MONITORED = 0.2;
const FAMILIARITY_CAP = 1.8;

/** Pure: is this hop worn enough to be flagged? Exported for the NetMap + tests. */
export function isHopMonitored(
  hopId: string,
  histogram: Record<string, number>,
): boolean {
  return (histogram[hopId] ?? 0) >= MONITOR_THRESHOLD;
}

/** Stable key for an undirected route leg. */
export function linkKey(a: string, b: string): string {
  return [a, b].sort().join('|');
}

/**
 * Pure: how worn a hop is, as a fraction of the monitored threshold. 0 = never
 * routed through, 1 = just crossed into MONITORED, >1 = leaning on it hard.
 * The NetMap renders heat from this so wear is visible BEFORE the penalty
 * lands, instead of flipping from invisible to flagged in one hack.
 */
export function hopWear(
  hopId: string,
  histogram: Record<string, number>,
): number {
  return (histogram[hopId] ?? 0) / MONITOR_THRESHOLD;
}

/** Pure: same idea for a route leg, off the link histogram. */
export function linkWear(
  a: string,
  b: string,
  links: Record<string, number>,
): number {
  return (links[linkKey(a, b)] ?? 0) / MONITOR_THRESHOLD;
}

/**
 * Pure: this single hop's contribution to the route's trace multiplier, as a
 * fraction (0.2 = "+20% trace"). Zero until the hop is monitored. Exported so
 * the UI can quote the real number rather than a vague warning.
 */
export function hopTracePenalty(
  hopId: string,
  histogram: Record<string, number>,
): number {
  const c = histogram[hopId] ?? 0;
  if (c < MONITOR_THRESHOLD) return 0;
  return PER_MONITORED * (1 + (c - MONITOR_THRESHOLD) * 0.1);
}

/**
 * Pure: trace-speed multiplier (≥1) for reusing worn hops. Grows with how many
 * monitored hops the route contains and how over-used each is; capped so a
 * familiar route is a real cost, never an instant loss. Exported for tests.
 */
export function routeFamiliarityMultiplier(
  route: string[],
  histogram: Record<string, number>,
): number {
  let mult = 1;
  for (const hop of route) {
    if (hop === 'gateway') continue;
    const c = histogram[hop] ?? 0;
    if (c >= MONITOR_THRESHOLD) {
      mult += PER_MONITORED * (1 + (c - MONITOR_THRESHOLD) * 0.1);
    }
  }
  return Math.min(FAMILIARITY_CAP, mult);
}

export const useNemesisStore = create<NemesisState>((set, get) => ({
  hopHistogram: {},
  linkHistogram: {},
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
  wardActive: false,

  raiseWard: () => set({ wardActive: true }),

  consumeWard: () => {
    if (!get().wardActive) return false;
    set({ wardActive: false });
    return true;
  },

  observeHack: (route, maskedHops = []) =>
    set((s) => {
      const masked = new Set(maskedHops);
      const next = { ...s.hopHistogram };
      route.forEach((id) => {
        if (id === 'gateway') return;
        // Hidden inside someone else's traffic → nothing of yours to fingerprint.
        if (masked.has(id)) return;
        next[id] = (next[id] ?? 0) + 1;
      });
      // Legs wear too — including the gateway's first hop, which the node
      // histogram deliberately ignores (you always start there, so it says
      // nothing about your habits; the wire you leave on does).
      const nextLinks = { ...s.linkHistogram };
      for (let i = 0; i < route.length - 1; i++) {
        const k = linkKey(route[i]!, route[i + 1]!);
        nextLinks[k] = (nextLinks[k] ?? 0) + 1;
      }
      // Hostility climbs faster with concentrated bounce patterns.
      const counts = Object.values(next);
      const concentration =
        counts.reduce((acc, c) => acc + (c > 2 ? c * 2 : c), 0) /
        Math.max(1, counts.length);
      const dHostility = 2 + Math.min(8, concentration / 4);
      return {
        hopHistogram: next,
        linkHistogram: nextLinks,
        observedHacks: s.observedHacks + 1,
        hostility: Math.min(100, s.hostility + dHostility),
      };
    }),

  /**
   * Raise hostility without logging a hack.
   *
   * Deliberately separate from `observeHack`: this moves how she *feels* about
   * you without touching `observedHacks`, which is what the story ladder keys
   * on. So a provocation can make her louder — it can even cross the intrusion
   * threshold — but it can never skip a beat of her arc.
   */
  provoke: (amount) =>
    set((s) => ({ hostility: Math.min(100, Math.max(0, s.hostility + amount)) })),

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
      linkHistogram: {},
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
      wardActive: false,
    }),
}));
