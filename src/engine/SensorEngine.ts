import type { NpcAgent, WorldServer } from '../types/network';
import { contactNodeId, stanceOf } from './AgentEngine';

/**
 * SensorEngine — the Passive Traffic Monitor bolted to your gateway.
 *
 * Seeing who else is on the wire used to be free, which stopped making sense
 * the moment that sighting became worth something (cover traffic, rival ETAs —
 * see AgentEngine). This module gates the *information*, never the effect: an
 * operator's noise still masks your hop whether or not you own the hardware to
 * notice. You just can't plan around what you can't see.
 *
 * Two axes grow with the level:
 *   • RANGE  — how many hops out from your gateway contacts register at all.
 *   • DETAIL — how much of a contact you can resolve: a blip, a handle, what
 *              they're doing, who they're racing.
 *
 * L0 is the gateway the previous owner left you: it picks up the nodes wired
 * directly to your own box, and only as anonymous blips. Enough that the wire
 * never looks dead, not enough to act on.
 *
 * PURE: no store access, no React, no Date/Math.random.
 */

export const SENSOR_MAX = 4;

/** Detection radius in hops from the gateway, by module level. */
export const SENSOR_RANGE_BY_LEVEL: readonly number[] = [1, 1, 2, 3, Infinity];

/**
 * How much of a contact resolves.
 *   blip   — something is there.
 *   handle — who it is.
 *   stance — neutral traffic vs. a rival hunting your contract. This is the
 *            level that makes cover traffic *usable* rather than accidental.
 *   intent — what a rival is racing for, and how long you have.
 */
export type SensorDetail = 'blip' | 'handle' | 'stance' | 'intent';

const DETAIL_BY_LEVEL: readonly SensorDetail[] = [
  'blip',
  'handle',
  'stance',
  'intent',
  'intent',
];

function clampLevel(level: number): number {
  return Math.max(0, Math.min(SENSOR_MAX, Math.floor(level)));
}

export function rangeForLevel(level: number): number {
  return SENSOR_RANGE_BY_LEVEL[clampLevel(level)]!;
}

export function detailForLevel(level: number): SensorDetail {
  return DETAIL_BY_LEVEL[clampLevel(level)]!;
}

/** True once the module resolves neutral-vs-rival — the cover-traffic gate. */
export function readsStance(level: number): boolean {
  const d = detailForLevel(level);
  return d === 'stance' || d === 'intent';
}

/** True once a rival's target and ETA resolve. */
export function readsIntent(level: number): boolean {
  return detailForLevel(level) === 'intent';
}

/**
 * Hop distance from `fromId` to every reachable server. Plain BFS over the
 * connection graph — unreachable nodes are simply absent.
 */
export function hopDistances(
  servers: WorldServer[],
  fromId: string,
): Record<string, number> {
  const byId = new Map(servers.map((s) => [s.id, s]));
  if (!byId.has(fromId)) return {};
  const dist: Record<string, number> = { [fromId]: 0 };
  const queue: string[] = [fromId];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!;
    const d = dist[id]!;
    for (const nb of byId.get(id)?.connections ?? []) {
      if (dist[nb] !== undefined) continue;
      dist[nb] = d + 1;
      queue.push(nb);
    }
  }
  return dist;
}

/** A contact as the monitor resolves it — never more than the level allows. */
export interface SensorContact {
  npc: NpcAgent;
  detail: SensorDetail;
  /** Only meaningful from 'handle' up. */
  handle: string | null;
  /** Only meaningful from 'stance' up. */
  stance: 'drifting' | 'racing' | null;
  /** Only meaningful at 'intent'. */
  raceTargetId: string | null;
}

/**
 * Resolve every agent the monitor picks up. An agent registers when the node
 * it's standing on — or, while it's out on the wire, either end of that wire —
 * is within range of the gateway.
 */
export function contacts(
  npcs: NpcAgent[],
  distances: Record<string, number>,
  level: number,
): SensorContact[] {
  const range = rangeForLevel(level);
  const detail = detailForLevel(level);
  const out: SensorContact[] = [];
  for (const npc of npcs) {
    const at = contactNodeId(npc);
    const near = at
      ? [at]
      : [npc.currentNodeId, npc.targetNodeId];
    const closest = near.reduce((best, id) => {
      const d = distances[id];
      return d !== undefined && d < best ? d : best;
    }, Infinity);
    // An unreachable node has no distance at all — at L4 (range Infinity) a
    // plain `closest > range` would wave it through, since Infinity is not
    // greater than Infinity. No wire to your gateway, no reading.
    if (!Number.isFinite(closest) || closest > range) continue;
    const stance = stanceOf(npc);
    out.push({
      npc,
      detail,
      handle: detail === 'blip' ? null : npc.handle,
      stance: readsStance(level) ? stance : null,
      raceTargetId:
        readsIntent(level) && stance === 'racing'
          ? (npc.raceTargetId ?? null)
          : null,
    });
  }
  return out;
}
