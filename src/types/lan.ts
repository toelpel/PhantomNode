/**
 * Internal-LAN infiltration types. Once a flagged target's auth falls, the hack
 * opens into a small internal network the player traverses with Scan/Force
 * (S1) — and later Probe/Spoof — under the same continuous trace.
 */

export type LanNodeKind = 'entry' | 'gate' | 'objective' | 'relay' | 'decoy';

/** What opens a node: nothing, a brute Force, or a forged-identity Spoof. */
export type LanLock = 'none' | 'force' | 'spoof';

export interface LanNode {
  id: string;
  kind: LanNodeKind;
  /** Which verb legitimately opens this node (revealed by Probe). */
  lock: LanLock;
  /** A trap — Forcing or Spoofing it spikes the trace and never breaches. */
  honeypot?: boolean;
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
  /** Node ids whose kind + lock are known (revealed by Probe). */
  probed: string[];
  /** Node ids the player owns / has moved past (entry starts breached). */
  breached: string[];
  objectiveReached: boolean;
}

export type LanVerb = 'scan' | 'probe' | 'force' | 'spoof';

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
  /** True when the attempt was wrong (wrong verb / honeypot) → trace spike. */
  spiked?: boolean;
}
