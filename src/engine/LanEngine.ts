import type { WorldServer } from '../types/network';
import type {
  LanAction,
  LanActionResult,
  LanGraph,
  LanLock,
  LanNode,
  LanState,
} from '../types/lan';
import { mulberry32, hashString } from './rng';
import { ArchetypeEngine } from './ArchetypeEngine';

/**
 * Pure internal-LAN engine. Deterministic + seeded like FileSystemEngine; no
 * React, no store access. The view owns the ephemeral LanState and applies
 * results (trace cost, reveals) to the session.
 *
 * S2 scope: four verbs and typed locks + honeypots.
 *   • Scan  — reveal a breached node's neighbours (quiet)
 *   • Probe — reveal a node's kind + lock (cheap; needed to choose the verb)
 *   • Spoof — open a `spoof` lock with a forged identity (quiet)
 *   • Force — break a `force` lock (loud)
 * Using the wrong verb, or Forcing/Spoofing a honeypot, spikes the trace.
 * (S3 grows the graph via procgen; S1's fixed line becomes this small branchy
 * graph so Probe/Spoof/honeypots have something to act on.)
 */

/** Base trace cost per verb before LAN-tool scaling. */
const BASE_COST: Record<'scan' | 'probe' | 'spoof' | 'force', number> = {
  scan: 2,
  probe: 1,
  spoof: 3, // quiet
  force: 7, // loud
};
const WRONG_COST = 10; // wrong verb / honeypot — a real spike (never scaled)

const edgeKey = (a: string, b: string): [string, string] =>
  a < b ? [a, b] : [b, a];

export const LanEngine = {
  /**
   * Does this target open into an internal LAN after auth? Decided by its
   * archetype (Maze does; Fortress/Watched/Legacy/Adaptive don't), not its raw
   * security level — a low-security Maze still opens into a LAN. The graph's
   * *depth* still scales with securityLevel (see graphFor).
   */
  hasLan(server: WorldServer): boolean {
    return ArchetypeEngine.profileFor(server).hasLan;
  },

  /**
   * Deterministic procedural internal graph, scaled by securityLevel. A
   * guaranteed entry→objective spine (so the objective is always reachable),
   * plus dead-end branches and honeypots. Higher security = longer spine, more
   * branches, more locks. Deterministic per (server.id, seed).
   */
  graphFor(server: WorldServer, seed: string): LanGraph {
    const rng = mulberry32(hashString(`${server.id}:${seed}`));
    const sec = Math.max(1, Math.min(5, server.securityLevel));
    const lock = (): LanLock => (rng() < 0.5 ? 'force' : 'spoof');

    const nodes: LanNode[] = [{ id: 'entry', kind: 'entry', lock: 'none' }];
    const edges: Array<[string, string]> = [];
    const placed: string[] = ['entry'];

    // Spine: entry → g1 … g(spineLen) → core. Length grows with security.
    const spineLen = 2 + sec;
    let prev = 'entry';
    for (let i = 1; i <= spineLen; i++) {
      const id = `g${i}`;
      nodes.push({ id, kind: 'gate', lock: lock() });
      edges.push(edgeKey(prev, id));
      placed.push(id);
      prev = id;
    }
    nodes.push({ id: 'core', kind: 'objective', lock: lock() });
    edges.push(edgeKey(prev, 'core'));

    // Dead-end branches + honeypots hang off the spine (never off the core).
    const branchCount = sec;
    for (let i = 1; i <= branchCount; i++) {
      const id = `b${i}`;
      const honeypot = rng() < 0.4;
      nodes.push({ id, kind: 'decoy', lock: lock(), honeypot });
      const anchor = placed[Math.floor(rng() * placed.length)]!;
      edges.push(edgeKey(anchor, id));
      placed.push(id);
    }

    return { nodes, edges, entryId: 'entry', objectiveId: 'core' };
  },

  initialState(graph: LanGraph): LanState {
    return {
      graph,
      discovered: [graph.entryId],
      probed: [graph.entryId],
      breached: [graph.entryId],
      objectiveReached: false,
    };
  },

  neighbours(graph: LanGraph, nodeId: string): string[] {
    const out: string[] = [];
    for (const [a, b] of graph.edges) {
      if (a === nodeId) out.push(b);
      else if (b === nodeId) out.push(a);
    }
    return out;
  },

  /** Scan reveals from a node you own. */
  canScan(state: LanState, nodeId: string): boolean {
    return state.breached.includes(nodeId);
  },

  /** Probe a revealed node you haven't identified yet. */
  canProbe(state: LanState, nodeId: string): boolean {
    return state.discovered.includes(nodeId) && !state.probed.includes(nodeId);
  },

  /** Force/Spoof can be attempted on a revealed, adjacent, not-yet-owned node. */
  canAttempt(state: LanState, nodeId: string): boolean {
    if (!state.discovered.includes(nodeId) || state.breached.includes(nodeId)) {
      return false;
    }
    return this.neighbours(state.graph, nodeId).some((nb) =>
      state.breached.includes(nb),
    );
  },

  applyAction(
    state: LanState,
    action: LanAction,
    opts?: { toolVersion?: number; mastery?: number },
  ): LanActionResult {
    const { verb, nodeId } = action;
    const v = opts?.toolVersion;
    const m = opts?.mastery;
    const node = state.graph.nodes.find((n) => n.id === nodeId);
    if (!node) return { state, traceCost: 0, revealed: [], ok: false };

    if (verb === 'scan') {
      if (!this.canScan(state, nodeId)) {
        return { state, traceCost: 0, revealed: [], ok: false };
      }
      const revealed = this.neighbours(state.graph, nodeId).filter(
        (id) => !state.discovered.includes(id),
      );
      return {
        state: { ...state, discovered: [...state.discovered, ...revealed] },
        traceCost: this.verbCost('scan', v, m),
        revealed,
        ok: true,
      };
    }

    if (verb === 'probe') {
      if (!this.canProbe(state, nodeId)) {
        return { state, traceCost: 0, revealed: [], ok: false };
      }
      return {
        state: { ...state, probed: [...state.probed, nodeId] },
        traceCost: this.verbCost('probe', v, m),
        revealed: [],
        ok: true,
      };
    }

    // force / spoof — must be a legal attempt target
    if (!this.canAttempt(state, nodeId)) {
      return { state, traceCost: 0, revealed: [], ok: false };
    }

    const rightVerb =
      !node.honeypot &&
      ((verb === 'force' && node.lock === 'force') ||
        (verb === 'spoof' && node.lock === 'spoof'));

    if (!rightVerb) {
      // Wrong verb or a honeypot — spikes the trace, no breach (unscaled).
      return {
        state,
        traceCost: WRONG_COST,
        revealed: [],
        ok: true,
        spiked: true,
      };
    }

    const breached = [...state.breached, nodeId];
    const isObjective = nodeId === state.graph.objectiveId;
    return {
      state: {
        ...state,
        breached,
        objectiveReached: state.objectiveReached || isObjective,
      },
      traceCost: this.verbCost(verb, v, m),
      revealed: [],
      ok: true,
    };
  },

  isObjectiveReached(state: LanState): boolean {
    return state.objectiveReached;
  },

  /**
   * Sentinel LOCK HARDEN countermeasure: upgrade one internal lock so a
   * memorised traversal path is contested. Picks an un-breached node (never the
   * entry), preferring one the player hasn't probed yet so it doesn't silently
   * invalidate known intel. Escalates none → spoof → force, and a force-lock
   * becomes a honeypot. Returns the graph unchanged if nothing is eligible.
   * Pure + deterministic (first eligible in node order).
   */
  hardenOne(graph: LanGraph, state: LanState): LanGraph {
    const eligible = (n: LanNode) =>
      n.id !== graph.entryId && !state.breached.includes(n.id);
    const pick =
      graph.nodes.find((n) => eligible(n) && !state.probed.includes(n.id)) ??
      graph.nodes.find(eligible);
    if (!pick) return graph;

    const harden = (n: LanNode): LanNode => {
      if (n.honeypot) return n; // already the nastiest state
      if (n.lock === 'none') return { ...n, lock: 'spoof' };
      if (n.lock === 'spoof') return { ...n, lock: 'force' };
      return { ...n, honeypot: true }; // force → honeypot
    };
    return {
      ...graph,
      nodes: graph.nodes.map((n) => (n.id === pick.id ? harden(n) : n)),
    };
  },

  /**
   * Trace-cost multiplier for the player's LAN-tool version. Higher version =
   * quieter (cheaper). No tool (undefined/0) is clumsy and *more* expensive.
   */
  toolFactor(toolVersion?: number): number {
    if (!toolVersion) return 1.6;
    return Math.max(0.4, 1 - (toolVersion - 1) * 0.12);
  },

  /**
   * Mastery multiplier — hand-flown LAN work makes every verb a little quieter
   * (up to 20% off at full mastery). Makes you better *at playing*, never a
   * skip (M4-consistent).
   */
  masteryFactor(mastery?: number): number {
    const m = Math.max(0, Math.min(100, mastery ?? 0));
    return 1 - (m / 100) * 0.2;
  },

  /** Scaled trace cost for a successful verb (tool version × mastery). */
  verbCost(
    verb: 'scan' | 'probe' | 'spoof' | 'force',
    toolVersion?: number,
    mastery?: number,
  ): number {
    return Math.max(
      1,
      Math.round(
        BASE_COST[verb] * this.toolFactor(toolVersion) * this.masteryFactor(mastery),
      ),
    );
  },
};
