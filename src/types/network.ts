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
}

import type { Sector } from './sector';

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
  /** Cooldown tick — sector side-channels are throttled per server. */
  sideChannelLockedUntil?: number;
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
}

export interface BounceRoute {
  nodes: string[];
}
