import type { Mission, MissionType } from '../types/game';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Lead } from '../types/lead';
import { FileSystemEngine } from './FileSystemEngine';
import { SECTOR_META } from '../types/sector';
import { hashString } from './rng';
import { ArchetypeEngine } from './ArchetypeEngine';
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

/**
 * Chance (%) that a qualifying breach STARTS a fresh procgen thread. Keeps leads
 * meaningful and the board from flooding. Info-yield (Legacy) targets bypass
 * this and always drop — reading their files is the whole point of hitting them.
 * Once a thread is going (authored or procgen), it always continues to its end.
 */
export const PROCGEN_DROP_RATE = 45;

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
  /** Ids not worth pointing at again — already breached, or already a lead's
   *  target. Preferred-against, but a fallback still points somewhere. */
  exhaustedIds?: Set<string>;
  /** Deterministic seed; the mission id is a good, stable choice. */
  seed: string;
}

/**
 * Choose the next target, best-fit first, but never a dead end:
 *   1. a fresh (undiscovered, un-exhausted) neighbour — the trail leads on
 *   2. any fresh server
 *   3. a hidden neighbour even if exhausted
 *   4. any hidden server (reveal-as-a-goal, even beyond current reach)
 */
function pickNextTarget(
  source: WorldServer,
  world: WorldServer[],
  discoveredIds: Set<string>,
  exhaustedIds: Set<string>,
  seed: string,
): WorldServer | null {
  const byId = new Map(world.map((s) => [s.id, s]));
  const hidden = (s: WorldServer | undefined): s is WorldServer =>
    !!s && s.type !== 'gateway' && !discoveredIds.has(s.id);
  const fresh = (s: WorldServer | undefined): s is WorldServer =>
    hidden(s) && !exhaustedIds.has(s.id);
  const neighbours = source.connections.map((id) => byId.get(id));

  const tiers: WorldServer[][] = [
    neighbours.filter(fresh),
    world.filter((s) => fresh(s) && s.id !== source.id),
    neighbours.filter(hidden),
    world.filter((s) => hidden(s) && s.id !== source.id),
  ];
  const pool = tiers.find((t) => t.length > 0);
  if (!pool) return null;
  const idx = hashString(`${source.id}:${seed}:reveal`) % pool.length;
  return pool[idx]!;
}

/**
 * Should a qualifying breach START a fresh procgen thread? Info-yield (Legacy)
 * targets always do; everything else drops at PROCGEN_DROP_RATE, deterministic
 * per (source, seed). Falls back to always-true if the archetype layer (#63)
 * isn't present.
 */
function shouldStartThread(source: WorldServer, seed: string): boolean {
  const yieldType = ArchetypeEngine.profileFor(source)?.yieldType ?? 'info';
  if (yieldType === 'info') return true;
  return hashString(`${source.id}:${seed}:drop`) % 100 < PROCGEN_DROP_RATE;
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
    // Rate-gate only the START of a fresh thread; a chain already in motion
    // always continues so it doesn't strand the player mid-investigation.
    if (nextStep === 1 && !shouldStartThread(source, seed)) return null;
    const reveal = pickNextTarget(
      source,
      world,
      discoveredIds,
      opts.exhaustedIds ?? new Set(),
      seed,
    );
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
    const missionId = `ml-${lead.id}`;
    // Data-as-key: the lead points at the exact file the trail needs. Naming it
    // explicitly lets the Vault flag it as a key (keep, don't sell) and delivery
    // validate against it. Uses the same seed the delivery fallback would.
    const keyFile = target
      ? FileSystemEngine.targetFileFor(target, missionId)
      : undefined;
    return {
      id: missionId,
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
      // The specific file this trail needs — the Vault flags it as a key.
      requiredKey: keyFile
        ? { serverId: lead.revealServerId, fileName: keyFile.name }
        : undefined,
    };
  },
};
