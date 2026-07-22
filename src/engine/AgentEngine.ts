import type { NpcAgent } from '../types/network';

/**
 * AgentEngine — what the other operators on the wire are worth to you.
 *
 * NPC agents drift between nodes every 8 ticks. Until now that was pure
 * decoration: a dot moved, and nothing followed from it. This engine turns a
 * sighting into a decision.
 *
 * **Cover traffic.** A neutral operator sitting on a node is noise you can hide
 * inside. Bounce through the node they're on and that hop runs quieter: the
 * trace is slower, and — the part that matters long-term — the FSB fingerprints
 * *their* session, not yours, so the hop takes no wear (see nemesisStore's hop
 * histogram). It's a moving, perishable resource: they wander off in a few
 * ticks, so it rewards reading the map at the moment you build the route.
 *
 * **Rivals are the opposite.** An operator racing you to a contract is not
 * cover — brushing past them means they make you, and the trace runs hotter.
 * Same sighting, opposite sign, told apart by the same information the map
 * already shows.
 *
 * PURE: no store access, no React, no Date/Math.random.
 */

/**
 * How close to a node (in edge-travel progress) an agent must be to count as
 * "on" it. Agents step 0.18 per move, so this is roughly the first and last
 * step of a crossing.
 */
export const CONTACT_BAND = 0.25;

/** Trace discount per hop that runs under neutral cover. */
export const COVER_PER_HOP = 0.08;

/** Floor on the cover discount — cover helps, it never trivialises a run. */
export const COVER_FLOOR = 0.8;

/** Trace penalty per hop where you brushed past a rival that's racing you. */
export const TIPOFF_PER_HOP = 0.12;

export type AgentStance = 'drifting' | 'racing';

export function stanceOf(npc: NpcAgent): AgentStance {
  return npc.raceTargetId ? 'racing' : 'drifting';
}

/**
 * The node this agent is close enough to be "at", or null while it's out on
 * the wire between two nodes.
 */
export function contactNodeId(npc: NpcAgent): string | null {
  if (npc.progress <= CONTACT_BAND) return npc.currentNodeId;
  if (npc.progress >= 1 - CONTACT_BAND) return npc.targetNodeId;
  return null;
}

/** Node ids currently occupied by an agent of the given stance. */
export function nodeIdsByStance(
  npcs: NpcAgent[],
  stance: AgentStance,
): Set<string> {
  const out = new Set<string>();
  for (const npc of npcs) {
    if (stanceOf(npc) !== stance) continue;
    const at = contactNodeId(npc);
    if (at) out.add(at);
  }
  return out;
}

/** Agents currently at a node, whatever they're doing. */
export function agentsAt(npcs: NpcAgent[], nodeId: string): NpcAgent[] {
  return npcs.filter((n) => contactNodeId(n) === nodeId);
}

/**
 * Hops of `route` (the gateway never counts — it's yours, there's nothing to
 * hide) that would run under neutral cover. A hop that also holds a rival is
 * NOT covered: you can't hide inside the noise of someone who's looking for you.
 */
export function coveredHops(route: string[], npcs: NpcAgent[]): string[] {
  const cover = nodeIdsByStance(npcs, 'drifting');
  const rivals = nodeIdsByStance(npcs, 'racing');
  return route.filter(
    (id) => id !== 'gateway' && cover.has(id) && !rivals.has(id),
  );
}

/** Hops of `route` where a racing rival would clock you on the way past. */
export function tippedHops(route: string[], npcs: NpcAgent[]): string[] {
  const rivals = nodeIdsByStance(npcs, 'racing');
  return route.filter((id) => id !== 'gateway' && rivals.has(id));
}

/**
 * Combined trace multiplier for who else is on your route. Below 1 you're
 * running under cover; above 1 you tipped off a rival. Floored so cover can
 * never take more than 20% off, uncapped upward so barging past several rivals
 * genuinely stings.
 */
export function coverMultiplier(route: string[], npcs: NpcAgent[]): number {
  const covered = coveredHops(route, npcs).length;
  const tipped = tippedHops(route, npcs).length;
  const mult = 1 - covered * COVER_PER_HOP + tipped * TIPOFF_PER_HOP;
  return Math.max(COVER_FLOOR, mult);
}
