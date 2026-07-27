import type { LanGraph, LanVerb } from '../types/lan';
import { mulberry32, hashString } from './rng';
import { LanEngine } from './LanEngine';

/**
 * The sysadmin who is on the network with you.
 *
 * Uplink ran a four-state admin over its LANs (`world/computer/lanmonitor.h`):
 * `SYSADMIN_ASLEEP → CURIOUS → SEARCHING → FOUNDYOU`, holding a *position* in
 * the network (`sysAdminCurrentSystem`) and walking toward the intruder, woken
 * by loud tools. Our LAN had the verbs and the loudness fiction — the catalogue
 * says LAN-Force "will probably be noticed" — but mechanically a wrong verb only
 * added trace. Nothing was in the network with you, so a LAN was a lock rather
 * than a chase.
 *
 * This engine is the ladder and the noise that drives it. Movement and the catch
 * live here too (see `advance`), but the view decides *when* to call it: he
 * moves on player ACTIONS, not on wall-clock ticks. That is deliberate — every
 * move of his is an answer to a move of yours, he can't run away from a player
 * who steps away from the keyboard, and it makes "one more Probe versus one more
 * step of his" the actual decision.
 *
 * Pure: state in, state out. No React, no store, no `Math.random`.
 */

export type AdminState = 'asleep' | 'curious' | 'searching' | 'found_you';

/** Ladder order, low → high. Index arithmetic is done against this. */
export const ADMIN_LADDER: readonly AdminState[] = [
  'asleep',
  'curious',
  'searching',
  'found_you',
] as const;

export interface LanAdmin {
  state: AdminState;
  /** Where he currently is. Always a node id in the graph. */
  nodeId: string;
  /**
   * The node he last heard something at, and is working toward. Null while
   * asleep — he has nothing to go on.
   */
  bearingNodeId: string | null;
  /**
   * How suspicious he is, 0..SUSPICION_MAX. The rung is *derived* from this
   * (see `stateFor`) rather than tracked separately — a first version carried a
   * rung plus a per-rung carry meter, and the leftover after a promotion was so
   * small that a single quiet action dropped him straight back to asleep. One
   * scalar with thresholds has no such seam.
   */
  suspicion: number;
  /**
   * Player-action index of the last catch, so one arrival can only ever fire
   * one `found_you` no matter how often the view re-renders.
   */
  lastCatchAction: number;
  /** How many player actions have been fed to him (his own clock). */
  actions: number;
}

/**
 * Suspicion thresholds. Tuned against the noise table below so that with a good
 * LAN suite a single Force does NOT wake him (that is what the suite buys), two
 * do, and with no tool at all one Force is enough. Shaking him off takes several
 * genuinely quiet actions, not one.
 */
export const CURIOUS_AT = 8;
export const SEARCHING_AT = 20;
/** Ceiling, so hammering a door can't bank unlimited suspicion. */
export const SUSPICION_MAX = 26;
/** Suspicion bled off by an action that made no noise. */
export const QUIET_BLEED = 3;
/** Trace added when he walks into you. */
export const CAUGHT_TRACE_COST = 12;

/**
 * Noise by verb OUTCOME, not by verb. This is the distinction that makes the
 * LAN's existing verb economy mean what it has only ever claimed: a clean Spoof
 * is a forged identity and nobody looks up; a *failed* one is a rejected
 * credential in somebody's log. Force is a door coming off its hinges either
 * way. Scan is passive — punishing a player for looking around teaches them not
 * to explore (the same rule the Cold Approach's noise ladder follows).
 */
export const VERB_NOISE: Record<string, number> = {
  'scan:ok': 0,
  'scan:fail': 0,
  'probe:ok': 1,
  'probe:fail': 2,
  'spoof:ok': 1,
  'spoof:fail': 8,
  'force:ok': 7,
  'force:fail': 9,
};

/** Plain-words label — never colour alone (§7, and colourblind players). */
export const ADMIN_LABEL: Record<AdminState, string> = {
  asleep: 'IDLE',
  curious: 'CURIOUS',
  searching: 'SEARCHING',
  found_you: 'FOUND YOU',
};

export const LanAdminEngine = {
  CURIOUS_AT,
  SEARCHING_AT,
  SUSPICION_MAX,
  QUIET_BLEED,
  CAUGHT_TRACE_COST,

  /**
   * The rung a suspicion level puts him on. `found_you` is deliberately NOT
   * derivable — it is reached by arriving on the player's node, never by noise,
   * so no amount of hammering can conjure a catch on the far side of the map.
   */
  stateFor(suspicion: number): AdminState {
    if (suspicion >= SEARCHING_AT) return 'searching';
    if (suspicion >= CURIOUS_AT) return 'curious';
    return 'asleep';
  },

  /**
   * Where he starts: a seeded node that is neither the entry (he isn't standing
   * on the door) nor the objective (the mainframe isn't where staff sit). Falls
   * back to any node on a degenerate graph rather than throwing.
   */
  initial(graph: LanGraph, seed: string): LanAdmin {
    const candidates = graph.nodes.filter(
      (n) => n.id !== graph.entryId && n.id !== graph.objectiveId,
    );
    const pool = candidates.length > 0 ? candidates : graph.nodes;
    const rng = mulberry32(hashString(`admin:${graph.entryId}:${seed}`));
    const pick = pool[Math.floor(rng() * pool.length)] ?? pool[0]!;
    return {
      state: 'asleep',
      nodeId: pick.id,
      bearingNodeId: null,
      suspicion: 0,
      lastCatchAction: -1,
      actions: 0,
    };
  },

  /** Raw noise for an outcome. Unknown verbs make none rather than throwing. */
  noiseFor(verb: LanVerb, ok: boolean): number {
    return VERB_NOISE[`${verb}:${ok ? 'ok' : 'fail'}`] ?? 0;
  },

  /**
   * Noise after the player's kit is taken into account. Reuses `LanEngine`'s
   * tool and mastery factors deliberately: the same investment that makes a verb
   * cheaper in trace makes it quieter here, so "a better LAN suite" is one idea
   * rather than two. This is the first time either factor has bought *stealth*
   * rather than cost.
   *
   * Never rounds a loud action down to silence — a Force is always heard.
   */
  scaledNoise(
    verb: LanVerb,
    ok: boolean,
    opts?: { toolVersion?: number; mastery?: number },
  ): number {
    const base = this.noiseFor(verb, ok);
    if (base === 0) return 0;
    const scaled =
      base *
      LanEngine.toolFactor(opts?.toolVersion) *
      LanEngine.masteryFactor(opts?.mastery);
    return Math.max(1, Math.round(scaled));
  },

  /** Rung index in ADMIN_LADDER. */
  rung(state: AdminState): number {
    return Math.max(0, ADMIN_LADDER.indexOf(state));
  },

  /** Does he move at this state? Only once he's actually hunting. */
  isHunting(state: AdminState): boolean {
    return this.rung(state) >= this.rung('searching');
  },

  /** Is he visible to the player? `asleep` is hidden — the first loud act reveals him. */
  isVisible(state: AdminState): boolean {
    return state !== 'asleep';
  },

  /**
   * Fold one player action into his state: noise in, rung and bearing out.
   *
   * A loud outcome hands him a **bearing** — the node the noise came from — even
   * if it doesn't promote him yet, because knowing roughly where you are is what
   * he gains first. A silent action bleeds the meter and, at zero, walks him
   * back down a rung: patience is a strategy, not merely a slower win.
   *
   * `found_you` is not reached by noise. It is reached by him arriving on your
   * node (see `step`), so no amount of hammering can conjure a catch out of thin
   * air on the far side of the map.
   */
  hear(
    admin: LanAdmin,
    verb: LanVerb,
    ok: boolean,
    atNodeId: string,
    opts?: { toolVersion?: number; mastery?: number },
  ): LanAdmin {
    const gained = this.scaledNoise(verb, ok, opts);
    const suspicion = Math.max(
      0,
      Math.min(SUSPICION_MAX, admin.suspicion + (gained > 0 ? gained : -QUIET_BLEED)),
    );
    const state = this.stateFor(suspicion);
    return {
      ...admin,
      actions: admin.actions + 1,
      suspicion,
      state,
      // The bearing only ever follows NOISE — a quiet action tells him nothing
      // about where you are. Going fully cold loses the thread entirely.
      bearingNodeId:
        gained > 0 ? atNodeId : state === 'asleep' ? null : admin.bearingNodeId,
    };
  },

  /**
   * One step along the graph toward his bearing. Adjacency is guaranteed by
   * construction: the next node is chosen from `LanEngine.neighbours`, using a
   * BFS toward the bearing, so he can never teleport. Ties break on node order
   * for determinism.
   *
   * Returns him unchanged when he isn't hunting, has no bearing, or is already
   * standing on it.
   */
  step(admin: LanAdmin, graph: LanGraph): LanAdmin {
    if (!this.isHunting(admin.state)) return admin;
    const goal = admin.bearingNodeId;
    if (!goal || goal === admin.nodeId) return admin;
    const next = this.nextHopToward(graph, admin.nodeId, goal);
    if (!next) return admin;
    return { ...admin, nodeId: next };
  },

  /**
   * The neighbour of `from` on a shortest path to `goal`, or null if there is no
   * path. BFS from `from`, then walk the parent chain back — so the answer is
   * always adjacent to `from`.
   */
  nextHopToward(graph: LanGraph, from: string, goal: string): string | null {
    if (from === goal) return null;
    const parent = new Map<string, string>();
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const nb of LanEngine.neighbours(graph, cur)) {
        if (seen.has(nb)) continue;
        seen.add(nb);
        parent.set(nb, cur);
        if (nb === goal) {
          let node = nb;
          while (parent.get(node) !== from) {
            const up = parent.get(node);
            if (!up) return null;
            node = up;
          }
          return node;
        }
        queue.push(nb);
      }
    }
    return null;
  },

  /**
   * Has he just walked into the player? True only on a *fresh* arrival — the
   * catch is stamped with his action counter, so re-rendering the view can never
   * fire it twice for one arrival.
   */
  catches(admin: LanAdmin, playerNodeId: string): boolean {
    return (
      this.isHunting(admin.state) &&
      admin.nodeId === playerNodeId &&
      admin.lastCatchAction !== admin.actions
    );
  },

  /**
   * Resolve a catch: he has you — and then he loses you again.
   *
   * Deliberately NOT a fail state: a trace spike and a hardened lock behind you
   * (the caller applies both), then he drops to `curious` with **no bearing**.
   * Wrong moves cost, they don't kill (§8a.4).
   *
   * The cooldown is the important half. Leaving him `searching` on your node
   * would re-catch you on every subsequent action — an unescapable grinder
   * rather than a chase. Dropping the bearing means he has to be given the
   * thread again, so a catch reads as "he found the intrusion, sounded the
   * alarm, and started over" — which is also what a real admin would do.
   * Capped and cooled, exactly like every Sentinel countermeasure.
   */
  resolveCatch(admin: LanAdmin, _playerNodeId: string): LanAdmin {
    return {
      ...admin,
      // Set explicitly: `found_you` is the one rung noise cannot reach, so it is
      // the one rung that has to be assigned. The next action re-derives his
      // state from suspicion, so this is a beat rather than a resting place.
      state: 'found_you',
      suspicion: 0,
      bearingNodeId: null,
      lastCatchAction: admin.actions,
    };
  },
};
