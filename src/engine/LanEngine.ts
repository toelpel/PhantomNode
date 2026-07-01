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
 * S1 scope: a tiny fixed graph (entry → gate → objective) and two verbs —
 * Scan (reveal a breached node's neighbours) and Force (break an adjacent
 * locked gate). Later slices grow the graph, verbs, and generation.
 */

const SCAN_COST = 2; // quiet
const FORCE_COST = 6; // loud

/** Targets that open into an internal LAN. S1: exactly one (see #36). */
const LAN_TARGET_IDS = new Set<string>(['corp-vantage']);

const edgeKey = (a: string, b: string): [string, string] =>
  a < b ? [a, b] : [b, a];

export const LanEngine = {
  /** Whether breaching this target opens an internal LAN. */
  hasLan(server: WorldServer): boolean {
    return LAN_TARGET_IDS.has(server.id);
  },

  /**
   * Deterministic internal graph for a target. S1 is a fixed 3-node line
   * (entry → gate → objective); the seed is threaded through for stability and
   * so later slices can grow it without changing the signature.
   */
  graphFor(server: WorldServer, seed: string): LanGraph {
    // Seeded now so S3 can vary size deterministically; unused shape in S1.
    void mulberry32(hashString(`${server.id}:${seed}`));
    const nodes: LanNode[] = [
      { id: 'entry', kind: 'entry', locked: false },
      { id: 'gate', kind: 'gate', locked: true },
      { id: 'core', kind: 'objective', locked: true },
    ];
    const edges: Array<[string, string]> = [
      edgeKey('entry', 'gate'),
      edgeKey('gate', 'core'),
    ];
    return { nodes, edges, entryId: 'entry', objectiveId: 'core' };
  },

  /** Fresh traversal state — you start with a foothold on the entry node. */
  initialState(graph: LanGraph): LanState {
    return {
      graph,
      discovered: [graph.entryId],
      breached: [graph.entryId],
      objectiveReached: false,
    };
  },

  /** Neighbour ids of a node in the graph. */
  neighbours(graph: LanGraph, nodeId: string): string[] {
    const out: string[] = [];
    for (const [a, b] of graph.edges) {
      if (a === nodeId) out.push(b);
      else if (b === nodeId) out.push(a);
    }
    return out;
  },

  /** Can the player Scan from this node? (must own it) */
  canScan(state: LanState, nodeId: string): boolean {
    return state.breached.includes(nodeId);
  },

  /** Can the player Force this node? (revealed, locked, adjacent to a foothold) */
  canForce(state: LanState, nodeId: string): boolean {
    const node = state.graph.nodes.find((n) => n.id === nodeId);
    if (!node || !node.locked || state.breached.includes(nodeId)) return false;
    if (!state.discovered.includes(nodeId)) return false;
    return this.neighbours(state.graph, nodeId).some((nb) =>
      state.breached.includes(nb),
    );
  },

  applyAction(state: LanState, action: LanAction): LanActionResult {
    if (action.verb === 'scan') {
      if (!this.canScan(state, action.nodeId)) {
        return { state, traceCost: 0, revealed: [], ok: false };
      }
      const revealed = this.neighbours(state.graph, action.nodeId).filter(
        (id) => !state.discovered.includes(id),
      );
      return {
        state: { ...state, discovered: [...state.discovered, ...revealed] },
        traceCost: SCAN_COST,
        revealed,
        ok: true,
      };
    }

    // force
    if (!this.canForce(state, action.nodeId)) {
      return { state, traceCost: 0, revealed: [], ok: false };
    }
    const breached = [...state.breached, action.nodeId];
    const isObjective = action.nodeId === state.graph.objectiveId;
    return {
      state: {
        ...state,
        breached,
        objectiveReached: state.objectiveReached || isObjective,
      },
      traceCost: FORCE_COST,
      revealed: [],
      ok: true,
    };
  },

  isObjectiveReached(state: LanState): boolean {
    return state.objectiveReached;
  },
};
