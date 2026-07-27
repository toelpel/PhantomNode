export type ServerType =
  | 'gateway'
  | 'isp'
  | 'academic'
  | 'corporate'
  | 'bank'
  | 'government'
  | 'darknet'
  // 2026 expansion surfaces — spawned by the procgen world expander at
  // higher reputation tiers (NetworkEngine.expandWorld).
  | 'cloud'
  | 'iot'
  | 'exchange'
  | 'mesh';

export type SecurityLevel = 1 | 2 | 3 | 4 | 5;

export interface LogEntry {
  id: string;
  timestamp: number;
  sourceIp: string;
  action: string;
  deleted: boolean;
  /** True for the player's own footprint — the deferred-consequence system
   *  only ever acts on these. Seeded lore/easter-egg logs omit it. */
  player?: boolean;
  /** 0..1 weight of the intrusion — drives notice speed, heat, and the
   *  trace an unscrubbed log preloads onto the next breach of this host. */
  severity?: number;
  /** Tick an admin will notice this footprint if it isn't scrubbed first. */
  noticeAtTick?: number;
  /** Set once the notice has fired (heat applied, host on alert). */
  noticed?: boolean;
  /**
   * The bounce route that left this footprint (source→target), stamped when the
   * log is written so a pursuer can walk it later (TracerEngine). Only on player
   * footprints; absent on lore/egg logs and pre-pursuer saves.
   */
  route?: string[];
  /**
   * Falsified: the source was overwritten (LogViewer's premium overwrite tool)
   * to point at someone else. A plain delete stops an ordinary tracer but an
   * elite one undeletes it; an overwritten log instead *diverts* an ordinary
   * tracer to the planted `sourceIp` (framing) and only an elite pursuer
   * recovers the true origin. See LogEngine.traceLog.
   */
  overwritten?: boolean;
  /**
   * WHAT KIND of hole the scrub left, when this footprint has been scrubbed.
   *
   * Uplink's LogDeleter ladder changed the evidence rather than the clock: v1
   * emptied the log and left the row, v2 left "a distinctive blank space", v3
   * wrote somebody else's legitimate log over yours, v4 closed the gap
   * ("impossible to detect"). Ours differed only in speed. Set at scrub time
   * from the scrubber's version — see `LogEngine.evidenceFor`.
   *
   * Absent on a footprint that has never been scrubbed, and on pre-ladder saves
   * (which read as the kind whose recovery threshold is the historical one, so
   * an existing save behaves exactly as it did).
   */
  evidence?: EvidenceKind;
}

/**
 * The four grades of scrubbed footprint, weakest first. Two things follow from
 * the kind: which pursuer rank can recover the trail out of it, and whether a
 * host can still notice that something was tampered with.
 */
export type EvidenceKind = 'emptied' | 'blanked' | 'closed' | 'sealed';

import type { Sector } from './sector';
import type { SentinelState } from '../engine/SentinelEngine';
import type { ServerArchetype } from '../engine/ArchetypeEngine';
import type { LoadoutEntry } from './player';
import type { RecordKind } from './identity';

/**
 * A persistent foothold left behind after a successful breach — you were
 * already inside, so the front-door bypass (proxies + password) can be skipped
 * on re-entry while it lives. It coexists with `hardenServer`: hardening raises
 * the FRONT door (proxies/passwordStrength); this is the BACK door. They only
 * pull the implant once they *detect* the intrusion — i.e. when your access
 * logs are noticed (LogEngine) — or it simply times out. See BackdoorEngine.
 */
export interface Backdoor {
  /** Game-tick the foothold was planted (last successful breach). */
  plantedTick: number;
  /** Game-tick it goes cold on its own if never detected first. */
  expiresTick: number;
}

export interface WorldServer {
  id: string;
  name: string;
  ip: string;
  type: ServerType;
  sector: Sector;
  securityLevel: SecurityLevel;
  proxies: number;
  passwordStrength: number;
  logs: LogEntry[];
  x: number;
  y: number;
  owner: string;
  connections: string[];
  hacked: boolean;
  owned: boolean;
  /** This target's personality — which approach it rewards/punishes, decoupled
   *  from `securityLevel`. Optional: when absent, ArchetypeEngine.resolve
   *  derives a default from `type`, so existing saves and procgen stay valid. */
  archetype?: ServerArchetype;
  /** Per-channel cooldown — a sector side-channel, once pulled, can't be pulled
   *  again on THIS server until the given game-tick. Keyed by channel id, so
   *  using one channel doesn't lock the others. Persists with the server. */
  sideChannelCooldowns?: Record<string, number>;
  /** A live foothold from a prior breach — lets re-entry skip the front-door
   *  bypass phases until it's detected (logs noticed) or times out. */
  backdoor?: Backdoor;
  /** When set, this host is a global-database server that surfaces the whole
   *  population's records of this kind (Civil Registry, Criminal Database,
   *  Academic Registry). Financial records attach to bank servers by `type`
   *  instead. See engine/IdentityEngine + FileSystemEngine.recordFilesFor. */
  recordDb?: RecordKind;
  /** Trust edges — the tenant server ids this Identity Provider (SSO) federates.
   *  Distinct from routing `connections`: these are the downstream hosts that
   *  trust this IdP's tokens, so breaching it can mint a token that pre-solves
   *  their auth phase (the supply-chain pivot). Only set on `identity`-sector
   *  nodes. See NetworkEngine (sets it on procgen IdPs) + the federation-token
   *  synergy. */
  federates?: string[];
}

export type HackPhase =
  | 'idle'
  | 'routing'
  | 'connecting'
  | 'proxies'
  | 'password'
  | 'access'
  | 'cleaning'
  | 'complete';

export interface HackSession {
  id: string;
  missionId: string | null;
  targetServerId: string;
  bounceRoute: string[];
  /** Wall-clock ms — kept for session id uniqueness only. */
  startedAt: number;
  /** Game-tick when the session began — used for speed-bonus accounting. */
  startedAtTick: number;
  phase: HackPhase;
  traceProgress: number;
  traceSpeed: number;
  connected: boolean;
  logsCleaned: string[];
  accessGranted: boolean;
  /** Per-phase progress 0..100 for UI animations driven by the orchestrator */
  phaseProgress: number;
  /** True when a live foothold let this session skip the proxy + password
   *  bypass phases (Connecting jumps straight to `access`). */
  skipBypass: boolean;
  /**
   * Stealth window: the live trace only climbs once armed. A loud connect arms
   * immediately; a COLD entry (foothold re-entry / phish-presolve) starts unarmed
   * and arms on the first tamper (front-door bypass or a download/deed) — so a
   * surgical read is free until you're spotted. See TraceEngine + tickTrace.
   */
  traceArmed: boolean;
  /**
   * One-shot: set the moment a cold session is first detected (armed). The
   * "you've been spotted" signal — The Pursuer (#154) keys off it. Absent on a
   * loud session (armed from connect, never a discrete detection moment).
   */
  detected?: boolean;
  /**
   * Proxy layers this breach does not have to break, spent at connect from a
   * banked debug hook. Distinct from `skipBypass`, which removes the front door
   * entirely — this only thins it. Absent on pre-hook saves.
   */
  proxyLayersSkipped?: number;
  /**
   * Hops that ran under another operator's cover traffic when this session
   * started. Captured at connect time — the agents have wandered off by the
   * time you disconnect — so completion can keep those hops out of the FSB's
   * fingerprint histogram. See engine/AgentEngine.
   */
  coveredHops: string[];
  /**
   * True once the active contract's actual objective has been performed this
   * session (the right file copied, the record deleted, the wire sent, …).
   * Free-roam means reaching `access` no longer implies the deed is done, so
   * direct-mission completion and deliverable payload requests gate on this.
   */
  objectiveDone?: boolean;
  /**
   * The Adaptive Sentinel defending this target, if any (security ≥ 4). An
   * in-session, per-target AI that reads how you break in and fires telegraphed
   * countermeasures. Absent on softer targets. See SentinelEngine.
   */
  sentinel?: SentinelState;
  /** The tools brought into this hack (slot-capped). usableSoftware filters to
   *  these while the session is live, so a tool left behind changes every phase. */
  loadout?: LoadoutEntry[];
}

export interface TraceState {
  active: boolean;
  progress: number;
  currentNodeIndex: number;
  gatewaySeized: boolean;
}

export interface NpcAgent {
  id: string;
  handle: string;
  color: string;
  currentNodeId: string;
  targetNodeId: string;
  progress: number;
  /** When set, this NPC is a rival racing to a contract's target (not drifting).
   *  Cleared when it arrives (scoop) or the player connects to the target. */
  raceMissionId?: string;
  raceTargetId?: string;
}

export interface BounceRoute {
  nodes: string[];
}
