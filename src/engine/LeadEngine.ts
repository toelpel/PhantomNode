import type { Mission, MissionType } from '../types/game';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Lead } from '../types/lead';
import { FileSystemEngine } from './FileSystemEngine';
import { SECTOR_META } from '../types/sector';
import { hashString } from './rng';
import { LEAD_THREADS, getLeadThread, type LeadThreadPayoff } from '../data/leadThreads';

/**
 * Pure investigation-lead engine. Deterministic + seeded like FileSystemEngine /
 * LootForge; no React, no store access. Decides whether a completed hack drops a
 * lead and where it points; continues a multi-step chain; turns a followed lead
 * into a normal linked contract; and reports a thread's finale payoff. The store
 * owns the leads slice and the reveal/spawn/payoff side effects.
 *
 * Two kinds of thread:
 *   • authored (data/leadThreads.ts) — a fixed spine (the Phantom Node S1 arc),
 *     seeded at new-game, whose steps are hand-written.
 *   • procgen — a fresh chain started by any qualifying breach, self-generating
 *     around undiscovered neighbours, capped so the board never runs forever.
 */

/** Mission types that can surface a lead — the ones that hand you information. */
const LEAD_TYPES = new Set<MissionType>(['steal_file', 'trace_hacker']);

/** How many leads a self-generated (procgen) chain runs before its payoff. */
export const PROCGEN_THREAD_STEPS = 3;

/** Generic payoff for finishing a procgen chain (authored threads define their own). */
const PROCGEN_PAYOFF: Pick<LeadThreadPayoff, 'credits' | 'rating'> = {
  credits: 2500,
  rating: 4,
};

/** The completed contract, with any thread context it carries. */
export interface LeadSource {
  id: string;
  type: MissionType;
  targetServerId: string;
  threadId?: string;
  leadStep?: number;
  leadSubject?: string;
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

  /** The step-1 leads of every authored thread — seeded onto the board at new-game. */
  seededLeads(): Lead[] {
    return LEAD_THREADS.map((thread) => {
      const first = thread.steps[0]!;
      return {
        id: `lead-${thread.id}-1`,
        threadId: thread.id,
        step: 1,
        subject: first.subject,
        fromServerId: 'gateway',
        fromMissionId: `seed-${thread.id}`,
        revealServerId: first.revealServerId,
        hint: first.hint,
        followed: false,
      };
    });
  },

  /**
   * Extract the NEXT lead in a chain from a completed breach, or null if none is
   * warranted (wrong type, unknown source, thread finished, or nothing hidden
   * left to point at). Continues the mission's thread when it carries one, else
   * starts a fresh procgen thread. Deterministic per (source, seed).
   */
  maybeExtract(opts: MaybeExtractOpts): Lead | null {
    const { mission, world, discoveredIds, seed } = opts;
    if (!LeadEngine.canDrop(mission.type)) return null;
    const source = world.find((s) => s.id === mission.targetServerId);
    if (!source) return null;

    const threadId = mission.threadId ?? mission.id;
    const nextStep = (mission.leadStep ?? 0) + 1;

    // Authored thread → hand-written next step (or done at its end).
    const authored = getLeadThread(threadId);
    if (authored) {
      const stepDef = authored.steps[nextStep - 1];
      if (!stepDef) return null; // thread complete — payoff handled by threadPayoff
      return {
        id: `lead-${threadId}-${nextStep}`,
        threadId,
        step: nextStep,
        subject: stepDef.subject,
        fromServerId: source.id,
        fromMissionId: mission.id,
        revealServerId: stepDef.revealServerId,
        hint: stepDef.hint,
        followed: false,
      };
    }

    // Procgen thread → capped self-generation around undiscovered neighbours.
    if (nextStep > PROCGEN_THREAD_STEPS) return null;
    const reveal = pickNextTarget(source, world, discoveredIds, seed);
    if (!reveal) return null;
    const subject =
      mission.leadSubject ??
      FileSystemEngine.targetFileFor(source, mission.id)?.subject ??
      source.owner;
    return {
      id: `lead-${threadId}-${nextStep}`,
      threadId,
      step: nextStep,
      subject,
      fromServerId: source.id,
      fromMissionId: mission.id,
      revealServerId: reveal.id,
      hint: buildHint(subject, reveal),
      followed: false,
    };
  },

  /**
   * The payoff for completing a thread's FINAL contract, or null if this
   * contract isn't a thread finale. Authored threads define their own payoff
   * (credits + rating + a mail); a finished procgen chain grants a generic bonus.
   */
  threadPayoff(mission: LeadSource): LeadThreadPayoff | null {
    if (!mission.threadId || mission.leadStep == null) return null;
    const authored = getLeadThread(mission.threadId);
    if (authored) {
      return mission.leadStep === authored.steps.length ? authored.payoff : null;
    }
    return mission.leadStep === PROCGEN_THREAD_STEPS
      ? {
          ...PROCGEN_PAYOFF,
          mailFrom: 'Anonymous Tip',
          mailSubject: 're: the trail runs cold',
          mailBody:
            'That is the end of this thread — the trail runs out here. Good work pulling it. A bonus for the full picture.',
        }
      : null;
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
      // Thread context so completing this contract continues the chain.
      threadId: lead.threadId,
      leadStep: lead.step,
      leadSubject: lead.subject,
    };
  },
};
