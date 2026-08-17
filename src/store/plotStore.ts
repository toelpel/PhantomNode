import { create } from 'zustand';
import { PlotEngine, type ScheduledBeat } from '../engine/PlotEngine';
import { S1_SCENES, S1_OPENING, S1_RATING_BEATS, type PlotApi } from '../data/s1plot';
import { useGameStore } from './gameStore';
import { useNetworkStore } from './networkStore';
import { useNemesisStore } from './nemesisStore';
import { usePlayerStore } from './playerStore';
import { EthicsEngine } from '../engine/EthicsEngine';

/** Hostility GHOST_7 gains when you defect from a side you'd committed to. */
const DEFECTION_HOSTILITY = 25;

/** helix = one pole, vance = the other; independent stays uncommitted. */
function sideOf(faction: 'helix' | 'vance'): -1 | 1 {
  return faction === 'helix' ? -1 : 1;
}

export type LoyaltyOutcome = 'committed' | 'defected' | 'unchanged';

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
  /**
   * Fire any reputation-milestone beat (#188) whose threshold `rating` has now
   * crossed and which hasn't fired. Fire-once via the same `fired` set, so it
   * persists and never repeats — the migrated home of the old ad-hoc S1 mail.
   */
  tickRating: (rating: number) => void;
  /** Set a passive action-gate flag (recruitment scenes branch on these). */
  setFlag: (key: string, value?: boolean) => void;
  /**
   * Nudge the number-race toward your committed side (helix purges the phantom,
   * vance controls it). No-op while uncommitted — there's no side to advance.
   */
  nudgeRace: (amount: number) => void;
  /**
   * Resolve the season by comparing the race vars; the underground standing
   * colours the ending (clean vs compromised). Pure read — the caller posts the
   * ending. The clean split is a RUNG comparison (`EthicsEngine`), so the story
   * reads the same ladder the player does.
   */
  resolveFinale: (ethics: number) => { outcome: 'control' | 'purge' | 'draw'; clean: boolean };
  /**
   * Align (or defect) from taking a faction contract. Commits if uncommitted;
   * flips + provokes GHOST_7 if you switch sides. No-op if you re-take your own
   * side. Returns what happened so the caller can telegraph it.
   */
  alignLoyalty: (faction: 'helix' | 'vance') => LoyaltyOutcome;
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

/** The api a scene runs against — mail/news + a read-only view of loyalty and
 *  the action-gate flags, so a recruitment scene can pick its variant. */
function plotApi(tick: number, loyalty: -1 | 0 | 1, flags: Record<string, boolean>): PlotApi {
  return {
    tick,
    loyalty,
    flags,
    mail: (m) =>
      useGameStore.getState().addMail({ ...m, read: false, faction: 'neutral' }),
    news: (headline) => useGameStore.getState().addNews(headline, null, false),
    heat: (n) => usePlayerStore.getState().addHeat(n),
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
    const api = plotApi(tick, s.loyalty, s.flags);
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

  tickRating: (rating) => {
    const fired = get().fired;
    const due = S1_RATING_BEATS.filter(
      (b) => rating >= b.rating && !fired.includes(b.key),
    );
    if (due.length === 0) return;
    for (const b of due) {
      useGameStore.getState().addMail({
        from: b.from,
        subject: b.subject,
        body: b.body,
        read: false,
        faction: b.faction,
      });
    }
    set((s) => ({ fired: [...s.fired, ...due.map((b) => b.key)] }));
  },

  setFlag: (key, value = true) => set((s) => ({ flags: { ...s.flags, [key]: value } })),

  nudgeRace: (amount) => {
    const side = get().loyalty;
    if (side === 0 || amount <= 0) return;
    set((s) => ({
      raceVars:
        side === -1
          ? { ...s.raceVars, purgeProgress: s.raceVars.purgeProgress + amount }
          : { ...s.raceVars, backdoorControl: s.raceVars.backdoorControl + amount },
    }));
  },

  resolveFinale: (ethics) => {
    const { backdoorControl, purgeProgress } = get().raceVars;
    const outcome =
      backdoorControl > purgeProgress
        ? 'control'
        : purgeProgress > backdoorControl
          ? 'purge'
          : 'draw';
    // The threshold is stated once, in EthicsEngine — never duplicated here.
    return { outcome, clean: EthicsEngine.isCleanStanding(ethics) };
  },

  alignLoyalty: (faction) => {
    const side = sideOf(faction);
    const cur = get().loyalty;
    if (cur === 0) {
      set((s) => ({ loyalty: side, flags: { ...s.flags, [`committed:${faction}`]: true } }));
      return 'committed';
    }
    if (cur === side) return 'unchanged'; // re-taking your own side
    // Switching sides — a defection. The spurned side (and GHOST_7, whose box
    // this was first) takes notice.
    set((s) => ({ loyalty: side, flags: { ...s.flags, defected: true } }));
    useNemesisStore.getState().provoke(DEFECTION_HOSTILITY);
    return 'defected';
  },

  reset: () => set({ ...INITIAL, pending: [], fired: [], flags: {}, loyalty: 0 }),
}));
