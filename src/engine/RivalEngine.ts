import type { WorldServer } from '../types/network';
import { hashString } from './rng';

/**
 * Pure rival-hacker pathing + assignment. A rival is an existing NpcAgent given
 * a contract target to race toward; this engine decides whether a contract draws
 * a rival, which node the rival steps to next (shortest path across the world
 * graph), and how many ticks until it arrives — so the store can turn a drifting
 * NPC into a legible clock on the player's dithering. No React, no store access.
 *
 * A target the player is actively connected to is never contested — the store
 * cancels the rival on connect; this engine only does graph + timing math.
 */

/** A hop takes ~6 npc advances (0.18 each) at the 8-tick npc cadence → ~48 ticks. */
export const TICKS_PER_HOP = 48;
/** Trainer-tier contracts (sec 1) are never contested — the early game stays calm. */
export const RIVAL_MIN_SECURITY = 2;
/** Chance (%) an eligible contract draws a rival. Deterministic per mission. */
export const RIVAL_CHANCE = 55;

type GraphNode = Pick<WorldServer, 'id' | 'connections'>;

function adjacency(servers: GraphNode[]): Map<string, string[]> {
  return new Map(servers.map((s) => [s.id, s.connections]));
}

/** BFS parent map from `fromId` over the world graph. */
function bfsParents(
  adj: Map<string, string[]>,
  fromId: string,
  targetId: string,
): Map<string, string | null> | null {
  if (fromId === targetId) return new Map([[fromId, null]]);
  const parent = new Map<string, string | null>([[fromId, null]]);
  const queue = [fromId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const nb of adj.get(cur) ?? []) {
      if (parent.has(nb)) continue;
      parent.set(nb, cur);
      if (nb === targetId) return parent;
      queue.push(nb);
    }
  }
  return null; // unreachable
}

export const RivalEngine = {
  /** Does this contract draw a rival? Deterministic per (mission, seed). */
  shouldAssignRival(
    mission: { id: string; securityLevel: number },
    seed: string,
  ): boolean {
    if (mission.securityLevel < RIVAL_MIN_SECURITY) return false;
    return hashString(`${mission.id}:${seed}:rival`) % 100 < RIVAL_CHANCE;
  },

  /** The neighbour of `fromId` on a shortest path to `targetId`, or null if unreachable. */
  nextHopToward(
    servers: GraphNode[],
    fromId: string,
    targetId: string,
  ): string | null {
    if (fromId === targetId) return null;
    const parent = bfsParents(adjacency(servers), fromId, targetId);
    if (!parent) return null;
    // Walk back from target to the node whose parent is fromId.
    let step = targetId;
    while (parent.get(step) !== fromId) {
      const p = parent.get(step);
      if (p == null) return null;
      step = p;
    }
    return step;
  },

  /** Hop distance from `fromId` to `targetId`, or Infinity if unreachable. */
  hopsBetween(servers: GraphNode[], fromId: string, targetId: string): number {
    if (fromId === targetId) return 0;
    const parent = bfsParents(adjacency(servers), fromId, targetId);
    if (!parent) return Infinity;
    let step: string | null = targetId;
    let hops = 0;
    while (step != null && step !== fromId) {
      step = parent.get(step) ?? null;
      hops++;
    }
    return step === fromId ? hops : Infinity;
  },

  /** Ticks until a rival at (hopsRemaining, progress-into-current-hop) arrives. */
  etaTicks(hopsRemaining: number, progress: number): number {
    if (!Number.isFinite(hopsRemaining)) return Infinity;
    return Math.max(0, Math.round((hopsRemaining - progress) * TICKS_PER_HOP));
  },
};
