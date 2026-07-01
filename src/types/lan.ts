/**
 * Internal-LAN infiltration types. Once a flagged target's auth falls, the hack
 * opens into a small internal network the player traverses with Scan/Force
 * (S1) — and later Probe/Spoof — under the same continuous trace.
 */

export type LanNodeKind = 'entry' | 'gate' | 'objective' | 'relay' | 'decoy';

export interface LanNode {
  id: string;
  kind: LanNodeKind;
  /** A locked node must be Forced (or Spoofed, later) before it's breached. */
  locked: boolean;
}

export interface LanGraph {
  nodes: LanNode[];
  /** Undirected links as sorted id pairs. */
  edges: Array<[string, string]>;
  entryId: string;
  objectiveId: string;
}

/** Ephemeral traversal state for one LAN session (lives in the LAN view). */
export interface LanState {
  graph: LanGraph;
  /** Node ids the player can see (fog-of-war reveals via Scan). */
  discovered: string[];
  /** Node ids the player owns / has moved past (entry starts breached). */
  breached: string[];
  objectiveReached: boolean;
}

export type LanVerb = 'scan' | 'force';

export interface LanAction {
  verb: LanVerb;
  nodeId: string;
}

export interface LanActionResult {
  state: LanState;
  /** Trace % this action costs (applied by the view via bumpTrace). */
  traceCost: number;
  /** Node ids newly revealed by this action (for feedback). */
  revealed: string[];
  /** Whether the action was legal + did something. */
  ok: boolean;
}
