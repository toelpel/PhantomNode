import { create } from 'zustand';
import { PlotEngine, type ScheduledBeat } from '../engine/PlotEngine';
import { S1_SCENES, S1_OPENING, type PlotApi } from '../data/s1plot';
import { useGameStore } from './gameStore';
import { useNetworkStore } from './networkStore';

/**
 * Season-1 plot state. A self-perpetuating chain of scheduled beats (PlotEngine)
 * that fire mail/news and enqueue their successors. Persisted per identity so
 * the arc resumes where it left off; every beat is fire-once (guarded by the
 * `fired` key set, the music/cheat-mail pattern).
 *
 * Loyalty and the number-race vars live here from day one (the fork + finale are
 * later slices) so the persisted shape is stable.
 */
export interface PlotState {
  /** The arc has begun (a trigger fired startArc). */
  started: boolean;
  /** Scheduled-but-unfired beats. */
  pending: ScheduledBeat[];
  /** Keys of beats already fired — the fire-once guard. */
  fired: string[];
  /** -1 = one faction, 0 = uncommitted, 1 = the other (set by the fork, later). */
  loyalty: -1 | 0 | 1;
  /** Number-race progress the finale compares (later slices nudge these). */
  raceVars: { backdoorControl: number; purgeProgress: number };
  /** Passive action-gate flags (later slices set/branch on these). */
  flags: Record<string, boolean>;

  /** Begin the arc (idempotent) — enqueues the opening beat. */
  startArc: (tick: number) => void;
  /** Fire every beat due at `tick`, then enqueue successors. */
  tickPlot: (tick: number) => void;
  reset: () => void;
}

const INITIAL = {
  started: false,
  pending: [] as ScheduledBeat[],
  fired: [] as string[],
  loyalty: 0 as -1 | 0 | 1,
  raceVars: { backdoorControl: 0, purgeProgress: 0 },
  flags: {} as Record<string, boolean>,
};

/** The api a scene runs against — mail + news, wired to the live stores. */
function plotApi(tick: number): PlotApi {
  return {
    tick,
    mail: (m) =>
      useGameStore.getState().addMail({ ...m, read: false, faction: 'neutral' }),
    news: (headline) => useGameStore.getState().addNews(headline, null, false),
  };
}

export const usePlotStore = create<PlotState>((set, get) => ({
  ...INITIAL,

  startArc: (tick) => {
    if (get().started) return;
    const seed = useNetworkStore.getState().worldSeed;
    set({
      started: true,
      pending: [
        PlotEngine.schedule(
          S1_OPENING.act,
          S1_OPENING.scene,
          tick,
          S1_OPENING.delay,
          S1_OPENING.spread ?? 0,
          seed,
        ),
      ],
    });
  },

  tickPlot: (tick) => {
    const s = get();
    if (!s.started || s.pending.length === 0) return;
    const due = PlotEngine.due(s.pending, tick);
    if (due.length === 0) return;

    const seed = useNetworkStore.getState().worldSeed;
    const api = plotApi(tick);
    const fired = [...s.fired];
    let pending = s.pending.filter((b) => !due.includes(b));

    for (const beat of due) {
      const key = PlotEngine.key(beat.act, beat.scene);
      if (fired.includes(key)) continue; // fire-once guard
      const scene = S1_SCENES[key];
      if (!scene) continue;
      scene.run(api);
      fired.push(key);
      for (const n of scene.next ?? []) {
        const nextKey = PlotEngine.key(n.act, n.scene);
        if (fired.includes(nextKey)) continue;
        pending.push(
          PlotEngine.schedule(n.act, n.scene, tick, n.delay, n.spread ?? 0, seed),
        );
      }
    }
    set({ fired, pending });
  },

  reset: () => set({ ...INITIAL, pending: [], fired: [], flags: {} }),
}));
