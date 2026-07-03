import type { Mission, MissionType } from '../types/game';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Lead } from '../types/lead';
import { FileSystemEngine } from './FileSystemEngine';
import { SECTOR_META } from '../types/sector';
import { hashString } from './rng';

/**
 * Pure investigation-lead engine. Deterministic + seeded like FileSystemEngine /
 * LootForge; no React, no store access. Decides whether a completed hack drops a
 * lead and, if so, where it points; and turns a followed lead into a normal
 * linked contract. The store owns the leads slice and the reveal/spawn side
 * effects.
 *
 * B1 scope: a fresh single-step lead per qualifying breach, pointing at an
 * undiscovered server (preferring the source's neighbours). Multi-step chaining
 * + a hand-authored thread (B2) and richer candidate selection / drop-rate
 * tuning (B3) build on this.
 */

/** Mission types that can surface a lead — the ones that hand you information. */
const LEAD_TYPES = new Set<MissionType>(['steal_file', 'trace_hacker']);

/** The completed contract as much of it as the engine needs. */
export interface LeadSource {
  id: string;
  type: MissionType;
  targetServerId: string;
}

export interface MaybeExtractOpts {
  mission: LeadSource;
  world: WorldServer[];
  /** Ids the player can already see — a lead only points at something hidden. */
  discoveredIds: Set<string>;
  /** Deterministic seed; the mission id is a good, stable choice. */
  seed: string;
}

function pickNextTarget(
  source: WorldServer,
  world: WorldServer[],
  discoveredIds: Set<string>,
  seed: string,
): WorldServer | null {
  const byId = new Map(world.map((s) => [s.id, s]));
  const undiscovered = (s: WorldServer | undefined): s is WorldServer =>
    !!s && s.type !== 'gateway' && !discoveredIds.has(s.id);

  // Prefer a hidden neighbour — the trail leads somewhere connected — then fall
  // back to any hidden server so a clue is never a dead end.
  const neighbours = source.connections.map((id) => byId.get(id)).filter(undiscovered);
  const pool =
    neighbours.length > 0
      ? neighbours
      : world.filter((s) => undiscovered(s) && s.id !== source.id);
  if (pool.length === 0) return null;
  const idx = hashString(`${source.id}:${seed}:reveal`) % pool.length;
  return pool[idx]!;
}

function buildHint(subject: string, target: WorldServer): string {
  const sector = SECTOR_META[target.sector].label.toLowerCase();
  return `${subject} turns up in ${target.owner}'s ${sector} records — follow the trail.`;
}

export const LeadEngine = {
  /** Which mission types can drop a lead. */
  canDrop(type: MissionType): boolean {
    return LEAD_TYPES.has(type);
  },

  /**
   * Extract a lead from a completed breach, or null if none is warranted (wrong
   * mission type, unknown source, or nothing hidden left to point at).
   * Deterministic per (source, seed).
   */
  maybeExtract(opts: MaybeExtractOpts): Lead | null {
    const { mission, world, discoveredIds, seed } = opts;
    if (!LeadEngine.canDrop(mission.type)) return null;
    const source = world.find((s) => s.id === mission.targetServerId);
    if (!source) return null;

    const reveal = pickNextTarget(source, world, discoveredIds, seed);
    if (!reveal) return null;

    // The through-line: the subject of record on the file this contract was
    // about — the same "who/what" that makes an investigation feel like a case.
    const subject =
      FileSystemEngine.targetFileFor(source, mission.id)?.subject ?? source.owner;

    const threadId = mission.id;
    const step = 1;
    return {
      id: `lead-${threadId}-${step}`,
      threadId,
      step,
      subject,
      fromServerId: source.id,
      fromMissionId: mission.id,
      revealServerId: reveal.id,
      hint: buildHint(subject, reveal),
      followed: false,
    };
  },

  /** Turn a followed lead into a normal linked contract against its target. */
  toMission(lead: Lead, world: WorldServer[]): Mission {
    const target = world.find((s) => s.id === lead.revealServerId);
    const sec = (target?.securityLevel ?? 1) as SecurityLevel;
    return {
      id: `ml-${lead.id}`,
      title: `Follow the trail: ${lead.subject}`,
      employer: 'Anonymous Tip',
      description: `${lead.hint}\n\nGet into ${
        target?.name ?? lead.revealServerId
      } and pull what connects to ${lead.subject}.`,
      targetServerId: lead.revealServerId,
      type: 'steal_file',
      reward: 800 + sec * 1200,
      reputationGain: Math.max(2, sec * 3),
      securityLevel: sec,
      deadline: null,
      completed: false,
      failed: false,
      accepted: false,
      faction: 'independent',
    };
  },
};
