import type { WorldServer } from '../types/network';
import type {
  LanAction,
  LanActionResult,
  LanGraph,
  LanNode,
  LanState,
} from '../types/lan';
import { mulberry32, hashString } from './rng';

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

const SCAN_COST = 2;
const PROBE_COST = 1;
const SPOOF_COST = 3; // quiet
const FORCE_COST = 7; // loud
const WRONG_COST = 10; // wrong verb / honeypot — a real spike

/** Targets that open into an internal LAN. S1/S2: exactly one (see #36). */
const LAN_TARGET_IDS = new Set<string>(['corp-vantage']);

const edgeKey = (a: string, b: string): [string, string] =>
  a < b ? [a, b] : [b, a];

export const LanEngine = {
  hasLan(server: WorldServer): boolean {
    return LAN_TARGET_IDS.has(server.id);
  },

  /**
   * Deterministic internal graph. S2 is a fixed branchy shape that exercises
   * both locks + a honeypot; the seed is threaded so S3 can vary it.
   *
   *   entry ─ g1(force) ─ g2(spoof) ─ core(force, objective)
   *     └─ trap(honeypot)
   */
  graphFor(server: WorldServer, seed: string): LanGraph {
    void mulberry32(hashString(`${server.id}:${seed}`));
    const nodes: LanNode[] = [
      { id: 'entry', kind: 'entry', lock: 'none' },
      { id: 'g1', kind: 'gate', lock: 'force' },
      { id: 'g2', kind: 'gate', lock: 'spoof' },
      { id: 'core', kind: 'objective', lock: 'force' },
      { id: 'trap', kind: 'decoy', lock: 'force', honeypot: true },
    ];
    const edges: Array<[string, string]> = [
      edgeKey('entry', 'g1'),
      edgeKey('g1', 'g2'),
      edgeKey('g2', 'core'),
      edgeKey('entry', 'trap'),
    ];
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

  applyAction(state: LanState, action: LanAction): LanActionResult {
    const { verb, nodeId } = action;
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
        traceCost: SCAN_COST,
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
        traceCost: PROBE_COST,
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
      // Wrong verb or a honeypot — spikes the trace, no breach.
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
      traceCost: verb === 'spoof' ? SPOOF_COST : FORCE_COST,
      revealed: [],
      ok: true,
    };
  },

  isObjectiveReached(state: LanState): boolean {
    return state.objectiveReached;
  },
};
