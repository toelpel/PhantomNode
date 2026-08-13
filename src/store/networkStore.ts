import { create } from 'zustand';
import type {
  HackPhase,
  HackSession,
  LogEntry,
  NpcAgent,
  SecurityLevel,
  TraceState,
  WorldServer,
} from '../types/network';
import {
  WORLD_SERVERS,
  getServerById,
  publishRuntimeServers,
} from '../data/servers';
import { NPC_COLORS, NPC_HANDLES } from '../data/npc';
import { TraceEngine } from '../engine/TraceEngine';
import { RequirementsEngine } from '../engine/RequirementsEngine';
import {
  SentinelEngine,
  SURGE_MULT,
  SURGE_TICKS,
  type SentinelTell,
  type Countermeasure,
} from '../engine/SentinelEngine';
import { LogEngine } from '../engine/LogEngine';
import { TracerEngine, type TracerState } from '../engine/TracerEngine';
import { LanEngine } from '../engine/LanEngine';
import { ArchetypeEngine } from '../engine/ArchetypeEngine';
import { RivalEngine } from '../engine/RivalEngine';
import { BackdoorEngine } from '../engine/BackdoorEngine';
import * as AgentEngine from '../engine/AgentEngine';
import { SoundEngine } from '../engine/SoundEngine';
import {
  useNemesisStore,
  routeFamiliarityMultiplier,
  isHopMonitored,
} from './nemesisStore';
import { DiscoveryEngine } from '../engine/DiscoveryEngine';
import { setWorldSeed, FileSystemEngine } from '../engine/FileSystemEngine';
import {
  setIdentityWorld,
  setRecordMutations,
  DEFAULT_POPULATION,
} from '../engine/IdentityEngine';
import type { RecordMutation } from '../types/identity';
import { usePlayerStore } from './playerStore';
import { useUIStore } from './uiStore';
import { useGameStore } from './gameStore';
import { useCheatStore } from './cheatStore';
import { useFxStore } from './fxStore';
import { useLegalStore } from './legalStore';
import { usePlotStore } from './plotStore';

const MAX_ROUTE_LENGTH = 8;

/**
 * The async tracer is the ELITE escalation, not the routine notice (augment, not
 * replace — see #154). It only dispatches when you're already hot and the
 * footprint is serious; its rank scales with heat, so a hot agent draws a
 * pursuer that can undelete.
 */
const TRACER_HEAT_THRESHOLD = 50;
const TRACER_SERIOUS_SEVERITY = 0.5;
/** Heat spike when a tracer walks a route all the way to your gateway. */
const TRACER_CAUGHT_HEAT = 30;

/** Ticks between passive "dwell" tells fed to a live sentinel. */
const DWELL_TELL_INTERVAL = 3;

/** How long a sentinel TOOL JAM keeps a tool offline. */
const SENTINEL_JAM_TICKS = 45;

/** Software category the sentinel jams for the phase the player is in. */
const JAM_CATEGORY_BY_PHASE: Partial<Record<HackPhase, string>> = {
  proxies: 'proxy_bypass',
  password: 'password_cracker',
  cleaning: 'log_deleter',
};

/**
 * TOOL JAM application: knock the tool the player is leaning on this phase
 * offline via GHOST_7's counter-strike channel (which the minigames already
 * respect through `disabledToolId`). Returns false if there's nothing to jam,
 * so the caller can fall back to a trace surge.
 */
function jamToolForPhase(phase: HackPhase, tick: number): boolean {
  const sw = usePlayerStore.getState().software;
  if (sw.length === 0) return false;
  const preferred = JAM_CATEGORY_BY_PHASE[phase];
  const lanFirst = phase === 'access' ? sw.filter((x) => x.category === 'lan') : [];
  const inCat = preferred ? sw.filter((x) => x.category === preferred) : [];
  const pool = inCat.length ? inCat : lanFirst.length ? lanFirst : sw;
  // Catalog is ~ascending version, so the last entry is the player's best.
  const pick = pool[pool.length - 1] ?? sw[0]!;
  useNemesisStore.getState().startCounter(pick.id, tick + SENTINEL_JAM_TICKS);
  return true;
}

/** Marker subject for the one-shot "first sentinel" intro mail (idempotent). */
const SENTINEL_INTRO_SUBJECT = 're: the thing watching you break in';

/**
 * Fire the diegetic onboarding beat the first time the player meets a sentinel.
 * Idempotent across reloads by checking the (persisted) mailbox for the marker
 * subject — no new persisted flag needed.
 */
function maybeSentinelIntro(targetName: string): void {
  const game = useGameStore.getState();
  if (game.mail.some((m) => m.subject === SENTINEL_INTRO_SUBJECT)) return;
  game.addMail({
    from: 'GHOST_7',
    subject: SENTINEL_INTRO_SUBJECT,
    body: `${targetName} isn't just walls and locks. it runs a sentinel — an AI that watches HOW you work and adapts mid-break. lean on one trick and it learns the trick.

three ways past it, and they stack:
· don't be predictable — vary your verbs, don't fumble, don't dwell.
· AI-Disrupter, deployed mid-hack, blinds its read.
· phish the box's maintainer first and it boots half-asleep.

i've watched it eat sloppier operators than you. mix it up. — G_7`,
    read: false,
    faction: 'neutral',
  });
  useUIStore.getState().pushToast({
    kind: 'event',
    title: 'SENTINEL DETECTED',
    body: `${targetName} runs an adaptive AI defender. Check your inbox.`,
    ttl: 5500,
  });
}

/** Human-readable line for each sentinel countermeasure (toasts + HUD). */
const MEASURE_LABEL: Record<Countermeasure, string> = {
  trace_surge: 'TRACE SURGE — the trace is racing.',
  re_cipher: 'RE-CIPHER — the proxy layer just rebuilt harder.',
  lock_harden: 'LOCK HARDEN — an internal lock just upgraded.',
  tool_jam: 'TOOL JAM — one of your tools is offline.',
};

/**
 * Initial discovery set. Gateway is yours; the two ISPs you uplink through
 * appear in the routing table the moment you boot; darknet-void is the
 * backdoor the previous gateway owner left embedded (see mail-001). Everything
 * else is fog of war.
 */
const INITIAL_DISCOVERED = ['gateway', 'isp-alpha', 'isp-beta', 'darknet-void'];

interface ProbeState {
  serverId: string;
  startedAtTick: number;
  durationTicks: number;
  /**
   * Accumulated *active* wall-clock time (ms) — only advances while the game
   * clock is running. Drives the smooth progress ring and the wall-clock
   * completion path, but is frozen by the UI heartbeat whenever the game is
   * paused, so a probe never progresses behind a paused clock.
   */
  elapsedMs: number;
}

interface NetworkState {
  servers: WorldServer[];
  session: HackSession | null;
  trace: TraceState;
  selectedRoute: string[];
  hoveredServerId: string | null;
  activeMissionTarget: string | null;
  npcAgents: NpcAgent[];
  warnedAt40: boolean;
  warnedAt70: boolean;
  /** One-shot "bail now" nudge fired the first time a live trace crosses 75%. */
  warnedBail: boolean;
  /** Mirrored from gameStore.clock.tick at the start of every tick. */
  currentTick: number;
  /** Server ids the player can see fully (name, IP, security). */
  discoveredServerIds: string[];
  /**
   * Player-arranged NetMap positions, keyed by server id. Purely cosmetic —
   * nothing in the engines reads node coordinates — so this stays OUT of
   * `servers` and the world data remains canonical. Empty = stock layout.
   */
  layout: Record<string, { x: number; y: number }>;
  /** Active scanner probe — at most one at a time. */
  probe: ProbeState | null;
  /** Last completed hack metadata, surfaced to gameStore for reward/news */
  lastCompletion: {
    targetServerId: string;
    missionId: string | null;
    elapsedTicks: number;
    /** True if this is the first time the box was ever breached (gates the
     *  freelance discovery bonus so re-hacking owned boxes doesn't pay). */
    firstBreach: boolean;
    /** True if the active contract's actual deed was performed this session. */
    objectiveDone: boolean;
  } | null;
  /** A contract a rival reached before the player — consumed by gameStore.tick. */
  scoopedMissionId: string | null;

  /**
   * A transient marker the NetMap draws on a node — the shell eggs' way of
   * pointing at something.
   *
   * It has to OUTLIVE the cue that created it, and that is the whole reason it
   * exists rather than the eggs just relying on their own animation. `matrix`
   * covers the entire screen for six seconds and surfaces a host on the first
   * frame; by the time the rain clears, the arrival is six seconds old and the
   * map looks exactly as it did before. The mark is what is still there when
   * the player can see again.
   *
   * `rabbit` — the host the rain surfaced. It attaches to that host's node,
   * which `matrix` has just made visible, so it draws on a real named card.
   *
   * `echo` — the address that answered `ping` with a hop count of zero. It
   * reveals nothing and unlocks nothing, so it deliberately does NOT sit on a
   * server: it is a free-floating anomaly with its own `pos`, an intruder in
   * your known space rather than a host on the wire. (A host that isn't
   * discovered has no visible node, so an echo pinned to a `serverId` would
   * have had nothing to draw on — which is exactly the bug this shape fixes.)
   *
   * Deliberately not persisted: it is a moment, and a moment restored from disk
   * is a haunting.
   */
  mapMark:
    | {
        ip: string;
        serverId: string | null;
        kind: 'rabbit' | 'echo';
        untilTick: number;
        /** World position for a free-floating mark (echo). Absent for rabbit. */
        pos?: { x: number; y: number };
      }
    | null;
  setMapMark: (
    mark:
      | {
          ip: string;
          serverId: string | null;
          kind: 'rabbit' | 'echo';
          untilTick: number;
          pos?: { x: number; y: number };
        }
      | null,
  ) => void;
  /** Retire the mark once its window closes. Called from the game tick. */
  tickMapMark: (currentTick: number) => void;

  /**
   * Regional blackout (ICS / utility grid). Server id → the game-tick the
   * lights come back on. While darkened, a hack whose route runs through or
   * against a node in here runs cooler (TraceEngine.blackoutMitigation). Persists
   * with the save; pruned on tick.
   */
  blackouts: Record<string, number>;
  /**
   * Induce a blackout centred on a utility node: darken it plus its direct
   * neighbours (1 hop) for a window, and raise heat. Called from the ICS
   * INDUCE BLACKOUT side-channel.
   */
  induceBlackout: (centerId: string, currentTick: number) => void;
  /** Set of server ids currently darkened (window still open) at this tick. */
  activeBlackouts: (currentTick: number) => Set<string>;
  /** Drop blackouts whose window has closed. Called from the game tick. */
  tickBlackouts: (currentTick: number) => void;

  /**
   * A transient scanner-range boost from piggybacking a breached satellite's
   * uplink (UPLINK PIGGYBACK). Widens the ghost reach map-wide until `untilTick`,
   * additive on top of the hardware scanner level. Persists; pruned on tick.
   */
  scannerBoost: { untilTick: number; bonus: number } | null;
  /** Piggyback a satellite uplink: add `bonus` hops of scanner range for a window. */
  boostScanner: (bonus: number, currentTick: number) => void;
  /** The scanner-range bonus in effect at this tick (0 if none / expired). */
  activeScannerBonus: (currentTick: number) => number;
  /** Retire the scanner boost once its window closes. Called from the game tick. */
  tickScannerBoost: (currentTick: number) => void;

  hoverServer: (id: string | null) => void;
  selectServer: (id: string) => void;
  /**
   * Remove a hop and everything downstream of it from the selected route (the
   * mobile RouteBar's tap-to-remove). A no-op mid-session — you can't rewire a
   * live bounce. Removing 'gateway' clears the whole route.
   */
  removeHop: (id: string) => void;
  clearRoute: () => void;
  setActiveMissionTarget: (id: string | null) => void;
  /** Assign a free NPC as a rival racing to a contract target. Returns the ETA
   *  in ticks, or null if no rival could be assigned (none free / unreachable). */
  assignRival: (missionId: string, targetId: string) => number | null;
  /** Stop any rival racing to `targetId` (the player just connected → claimed). */
  cancelRivalFor: (targetId: string) => void;
  /** Pop the scooped-contract id, if a rival arrived first this tick. */
  consumeScoopedMission: () => string | null;
  /** Live ETA (ticks) of the rival racing this contract, or null if none. */
  rivalEtaFor: (missionId: string) => number | null;
  setHackedServer: (id: string) => void;
  hardenServer: (id: string) => void;
  softenServer: (id: string) => void;
  /**
   * Put a sector side-channel on cooldown for a server (per channel id). Called
   * when the player pulls a freelance channel in the AccessTerminal so it can't
   * be farmed by reconnecting. Persists with the server. See SideChannelEngine.
   */
  lockSideChannel: (serverId: string, channelId: string, untilTick: number) => void;
  /**
   * Periodic global decay — every reinforced server drifts one notch back
   * toward its baseline. Called from gameStore.tick every ~1500 ticks.
   * Prevents the world from ratcheting up forever even if the player never
   * brings AI-Disrupter.
   */
  decayHardening: () => void;
  discoverServer: (id: string) => void;
  /** Reveal every host on the wire in one write. */
  revealAllServers: () => void;

  /**
   * Seed for generated world *content* — the files on each host, and the
   * easter egg a host may carry. Distinct from server placement, which is
   * hand-authored.
   */
  worldSeed: number;
  /** Adopt a seed (loading a save) and republish it to the file system. */
  setWorldSeed: (seed: number) => void;
  /** Roll a fresh world. Called when a new identity begins. */
  rollWorldSeed: () => void;
  /**
   * Sparse overlay of player-caused record edits, keyed by identity id then by
   * `<kind>.<field>`. Regenerated world + these edits replayed on top = a world
   * that remembers what you changed without abandoning "save the seed". Persisted
   * with the save; a new identity starts empty.
   */
  recordMutations: RecordMutation;
  /** Lay a single record edit on top of the world (persists). */
  editRecord: (identityId: string, field: string, value: string | number) => void;
  /** Replace the whole overlay (used by save-restore) and push it to the engine. */
  hydrateRecordMutations: (overlay: RecordMutation) => void;
  /** Park a node at a player-chosen spot on the NetMap. */
  setServerPosition: (id: string, x: number, y: number) => void;
  /** Drop every hand-placed position and fall back to the stock layout. */
  resetLayout: () => void;
  startProbe: (id: string, currentTick: number) => boolean;
  cancelProbe: () => void;
  tickProbe: (currentTick: number) => void;
  /** Advance the active probe by `deltaMs` of *unpaused* wall-clock time. */
  advanceProbe: (deltaMs: number) => void;
  applyWorldExpansion: (diff: {
    newServers: WorldServer[];
    anchorPatches: Array<{ anchorId: string; addConnectionIds: string[] }>;
  }) => void;

  /**
   * Trace bump shorthand used by every minigame. Replaces the
   * `useNetworkStore.setState({ session: {...s, traceProgress: ...} })`
   * incantation that previously lived in three places.
   */
  bumpTrace: (n: number) => void;
  /**
   * Feed the session's Adaptive Sentinel a tell (dwell / fumble / repeat /
   * noisy). No-op when the target has no sentinel. Telegraphs on the tick it
   * arms a countermeasure.
   */
  feedSentinel: (tell: SentinelTell) => void;
  /** Fire the armed sentinel countermeasure if its telegraph has elapsed. */
  fireSentinelIfReady: () => void;
  /** AI-Disrupter counterplay — blind the session's sentinel (drop + disarm). */
  deploySentinelDisrupt: (toolVersion: number) => void;
  startHack: (missionId: string | null, currentTick: number) => void;
  setPhase: (phase: HackPhase) => void;
  setPhaseProgress: (p: number) => void;
  /**
   * Trip the stealth window: arm the live trace on the first tamper. No-op once
   * armed. On a cold session's first arm it fires the one-shot "spotted" signal.
   */
  armTrace: () => void;
  cleanLog: (serverId: string) => void;
  disconnect: (clean: boolean) => void;
  /**
   * Player-initiated bail-out, valid in ANY phase and never fatal. You can
   * always cut the line to try something else. Pre-breach (still handshaking)
   * it's a clean exit; once you're in, it leaves an unscrubbed access log on
   * the target that an admin may notice later — but there's no instant
   * escalation, heat, or gateway seizure. The reckoning is deferred to the
   * logs system, not the disconnect itself. (Getting *caught* — active trace
   * hitting 100% while connected — still routes through disconnect(false).)
   */
  abandonHack: () => void;
  /**
   * Back-hack one bounce hop during a live escalation: scrub the outermost
   * still-dirty node, slowing the trace's climb. Clearing the whole route in
   * time shakes the trace off entirely (gateway safe). No-op outside an active
   * escalation. This is the player's counterplay to a forced disconnect.
   */
  backHackHop: () => void;
  resetSession: () => void;

  setCurrentTick: (tick: number) => void;
  tickTrace: (delta: number) => void;
  tickTraceEscalation: () => void;
  tickNpcs: (currentTick: number) => void;
  /** Fire the consequence for any unscrubbed player footprints whose notice
   *  window has elapsed: persistent heat + host goes on alert. */
  tickLogNotices: (currentTick: number) => void;
  /**
   * Asynchronous pursuers walking your saved bounce routes (the elite/high-heat
   * escalation above the routine Phase-5.6 notice). Persisted with the save.
   */
  tracers: TracerState[];
  /** Advance every live tracer; a catch spikes heat + telegraphs. */
  tickTracers: (currentTick: number) => void;
  /**
   * An operator has accepted a bounty on the player: mark one of the agents on
   * the wire as hunting (so the NetMap draws them racing at your gateway with a
   * live ETA, exactly as a contract-racing rival is drawn) and put a named
   * pursuer on the route the evidence recorded. Returns the handle that took it,
   * or null if nobody was free.
   */
  assignHunter: (opts: {
    bountyId: string;
    reportedById: string;
    evidenceLogId: string;
    currentTick: number;
  }) => string | null;
  /** Wipe the player's footprints from a host (LogViewer reconnect). Cancels
   *  any pending notice and clears its trace preload. */
  scrubServerLogs: (serverId: string) => void;
  /** Overwrite (falsify) your prints on a host — retarget the source to `decoyIp`,
   *  surviving undelete and diverting a tracer. Needs the LogForge tool. */
  overwriteServerLogs: (serverId: string, decoyIp: string) => void;

  /** Burn every live foothold at once — GHOST_7 rips your implants on a
   *  counter-hack. Returns how many were live so the caller can flavour it. */
  closeAllBackdoors: () => number;

  consumeCompletion: () => {
    targetServerId: string;
    missionId: string | null;
    elapsedTicks: number;
    firstBreach: boolean;
    objectiveDone: boolean;
  } | null;
}

const INITIAL_TRACE: TraceState = {
  active: false,
  progress: 0,
  currentNodeIndex: 0,
  gatewaySeized: false,
};

function initialNpcs(): NpcAgent[] {
  const seeds = ['darknet-void', 'darknet-shade', 'isp-gamma'];
  return seeds.map((nodeId, i) => {
    const node = getServerById(nodeId);
    const neighbour = node?.connections[0] ?? nodeId;
    return {
      id: `npc-${i}`,
      handle: NPC_HANDLES[i] ?? `AGENT_${i}`,
      color: NPC_COLORS[i % NPC_COLORS.length] ?? 'rgb(var(--color-darknet))',
      currentNodeId: nodeId,
      targetNodeId: neighbour,
      progress: 0,
    };
  });
}

/** ICS blackout window (in-game ticks the lights stay out) + its heat cost. */
const BLACKOUT_WINDOW = 120;
const BLACKOUT_HEAT = 6;

/** Satellite UPLINK PIGGYBACK: how long a scanner-range boost lasts (ticks). */
const SCANNER_BOOST_WINDOW = 150;

export const useNetworkStore = create<NetworkState>((set, get) => ({
  servers: WORLD_SERVERS.map((s) => ({ ...s, logs: [] })),
  session: null,
  trace: { ...INITIAL_TRACE },
  selectedRoute: [],
  hoveredServerId: null,
  activeMissionTarget: null,
  npcAgents: initialNpcs(),
  scoopedMissionId: null,
  mapMark: null,
  blackouts: {},
  scannerBoost: null,
  warnedAt40: false,
  warnedAt70: false,
  warnedBail: false,
  currentTick: 0,
  discoveredServerIds: [...INITIAL_DISCOVERED],
  layout: {},
  probe: null,
  tracers: [],
  lastCompletion: null,

  setCurrentTick: (tick) => set({ currentTick: tick }),

  hoverServer: (id) => set({ hoveredServerId: id }),

  selectServer: (id) => {
    const route = get().selectedRoute;
    if (id === 'gateway') return;
    // Ghosts/hidden nodes can't be routed through — they need to be probed
    // and discovered first. NetMap's ghost click handler routes elsewhere.
    if (!get().discoveredServerIds.includes(id)) return;

    const idx = route.indexOf(id);
    if (idx !== -1) {
      // Clicking a hop that's already in the chain DESELECTS it, and the rest
      // of the chain closes up around it — remove hop 2 and hop 1 now bounces
      // straight to hop 3. A bounce route is an ordered list of relays, not a
      // walk along graph edges, so the tail doesn't depend on the hop you just
      // pulled. (The mobile RouteBar's removeHop still truncates.)
      set({ selectedRoute: [...route.slice(0, idx), ...route.slice(idx + 1)] });
      return;
    }

    let next = route.length === 0 ? ['gateway', id] : [...route, id];
    if (next.length > MAX_ROUTE_LENGTH) next = next.slice(0, MAX_ROUTE_LENGTH);
    set({ selectedRoute: next });
  },

  removeHop: (id) => {
    if (get().session?.connected) return;
    const route = get().selectedRoute;
    const idx = route.indexOf(id);
    if (idx <= 0) {
      // Removing the gateway (or an id not in the route) clears everything.
      if (id === 'gateway') set({ selectedRoute: [] });
      return;
    }
    // Drop this hop and all hops after it; the preceding chain stays intact.
    set({ selectedRoute: route.slice(0, idx) });
  },

  clearRoute: () => set({ selectedRoute: [] }),

  setActiveMissionTarget: (id) => set({ activeMissionTarget: id }),

  assignRival: (missionId, targetId) => {
    const servers = get().servers;
    // Pick a free NPC (not already racing) that can reach the target.
    const free = get().npcAgents.find((n) => !n.raceTargetId);
    if (!free) return null;
    const nextHop = RivalEngine.nextHopToward(servers, free.currentNodeId, targetId);
    const hops = RivalEngine.hopsBetween(servers, free.currentNodeId, targetId);
    if (nextHop === null || !Number.isFinite(hops)) return null;
    set((s) => ({
      npcAgents: s.npcAgents.map((n) =>
        n.id === free.id
          ? { ...n, raceMissionId: missionId, raceTargetId: targetId, targetNodeId: nextHop, progress: 0 }
          : n,
      ),
    }));
    return RivalEngine.etaTicks(hops, 0);
  },

  assignHunter: ({ bountyId, reportedById, evidenceLogId, currentTick }) => {
    const servers = get().servers;
    // Somebody who isn't already busy racing a contract.
    const free = get().npcAgents.find((n) => !n.raceTargetId);
    if (!free) return null;

    // The route the evidence recorded — that is the trail they bought. No route
    // on the footprint means no trail to walk: the job is still taken (that is
    // market truth) but nobody can pursue it, which the caller reflects.
    const host = servers.find((s) => s.id === reportedById);
    const route = host?.logs.find((l) => l.id === evidenceLogId)?.route;

    const nextHop = RivalEngine.nextHopToward(servers, free.currentNodeId, 'gateway');
    set((s) => ({
      npcAgents: s.npcAgents.map((n) =>
        n.id === free.id
          ? {
              ...n,
              // They race at YOUR gateway, which is the literal truth of the job.
              raceMissionId: bountyId,
              raceTargetId: 'gateway',
              targetNodeId: nextHop ?? n.targetNodeId,
              progress: 0,
            }
          : n,
      ),
      tracers:
        route && route.length > 0 && !s.tracers.some((t) => t.bountyId === bountyId)
          ? [
              ...s.tracers,
              {
                ...TracerEngine.spawn(
                  `bounty-tracer-${bountyId}`,
                  route,
                  usePlayerStore.getState().heat,
                  currentTick,
                ),
                handle: free.handle,
                bountyId,
              },
            ]
          : s.tracers,
    }));
    return free.handle;
  },

  cancelRivalFor: (targetId) => {
    if (!get().npcAgents.some((n) => n.raceTargetId === targetId)) return;
    const servers = get().servers;
    set((s) => ({
      npcAgents: s.npcAgents.map((n) => {
        if (n.raceTargetId !== targetId) return n;
        // Resume drifting: aim at any neighbour of where it currently sits.
        const here = servers.find((sv) => sv.id === n.currentNodeId);
        const nb = here?.connections[0] ?? n.currentNodeId;
        return { ...n, raceMissionId: undefined, raceTargetId: undefined, targetNodeId: nb };
      }),
    }));
  },

  consumeScoopedMission: () => {
    const id = get().scoopedMissionId;
    if (id) set({ scoopedMissionId: null });
    return id;
  },

  rivalEtaFor: (missionId) => {
    const npc = get().npcAgents.find((n) => n.raceMissionId === missionId);
    if (!npc || !npc.raceTargetId) return null;
    const hops = RivalEngine.hopsBetween(get().servers, npc.currentNodeId, npc.raceTargetId);
    return RivalEngine.etaTicks(hops, npc.progress);
  },

  armTrace: () => {
    const s = get().session;
    if (!s || s.traceArmed) return;
    // First detection of a cold session — arm the climb and fire the one-shot.
    set({ session: { ...s, traceArmed: true, detected: true } });
    SoundEngine.traceWarning();
    useUIStore.getState().pushToast({
      kind: 'warning',
      title: 'SPOTTED',
      body: 'You tripped something — the trace is now live. So much for a quiet visit.',
      ttl: 3500,
    });
  },

  bumpTrace: (n) => {
    // Any discrete penalty is a tamper — trip the stealth window first, so a
    // cold entry's trace starts climbing the moment you do something noisy.
    get().armTrace();
    // Every discrete trace penalty in the game funnels through here — fumbled
    // proxy glyphs, timed-out layers, password misses, wrong AccessTerminal
    // records, download and deed spikes, sentinel surges, LAN honeypots. So
    // this is the one place the immunity hook has to hold, and freezing only
    // the per-tick climb in `tickTrace` was not enough: a player watching
    // "the trace stops climbing" saw it go 0 → 40% while the window was open,
    // because none of those penalties are per-tick.
    if (useCheatStore.getState().isTraceImmune(get().currentTick)) return;
    set((s) => {
      if (!s.session) return s;
      return {
        session: {
          ...s.session,
          traceProgress: Math.min(100, s.session.traceProgress + n),
        },
      };
    });
  },

  feedSentinel: (tell) => {
    const s = get().session;
    if (!s?.sentinel) return;
    const before = s.sentinel;
    const after = SentinelEngine.observe(before, tell, get().currentTick);
    set({ session: { ...s, sentinel: after } });
    // A fresh arm just landed — telegraph it one tick before it fires.
    if (before.armed === null && after.armed !== null) {
      SoundEngine.traceWarning();
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'SENTINEL LOCKING ON',
        body: `${MEASURE_LABEL[after.armed]} imminent — change your approach or blind it.`,
        ttl: 3500,
      });
    }
  },

  fireSentinelIfReady: () => {
    const s = get().session;
    if (!s?.sentinel) return;
    const tick = get().currentTick;
    if (!SentinelEngine.readyToFire(s.sentinel, tick)) return;
    const { state, measure } = SentinelEngine.fire(s.sentinel, tick);
    const phase = s.phase;
    const target = get().servers.find((sv) => sv.id === s.targetServerId);
    let next = state;
    // The measure the sentinel *wanted* may not apply in the current phase (you
    // can't re-cipher a proxy you've already cleared); it downgrades to a trace
    // surge so a fired countermeasure is never a no-op.
    let applied: Countermeasure = measure;
    const surge = () => {
      next = { ...next, surgeUntilTick: tick + SURGE_TICKS };
    };
    switch (measure) {
      case 'trace_surge':
        surge();
        break;
      case 're_cipher':
        if (phase === 'proxies') next = { ...next, reCipherNonce: next.reCipherNonce + 1 };
        else {
          applied = 'trace_surge';
          surge();
        }
        break;
      case 'lock_harden':
        if (phase === 'access' && target && LanEngine.hasLan(target)) {
          next = { ...next, lockHardenNonce: next.lockHardenNonce + 1 };
        } else {
          applied = 'trace_surge';
          surge();
        }
        break;
      case 'tool_jam':
        if (!jamToolForPhase(phase, tick)) {
          applied = 'trace_surge';
          surge();
        }
        break;
    }
    // The world reacts to the confrontation — once per session, a player-caused
    // headline (glows green on the ticker) marks the sentinel escalating.
    if (!next.newsPosted && target) {
      next = { ...next, newsPosted: true };
      useGameStore
        .getState()
        .addNews(
          `${target.owner} defensive AI escalates against an intruder`,
          target.id,
          true,
        );
    }
    set({ session: { ...s, sentinel: next } });
    SoundEngine.sentinelStrike();
    useUIStore.getState().pushToast({
      kind: 'warning',
      title: 'SENTINEL COUNTERMEASURE',
      body: MEASURE_LABEL[applied],
      ttl: 3500,
    });
  },

  deploySentinelDisrupt: (toolVersion) => {
    const s = get().session;
    if (!s?.sentinel) return;
    const tick = get().currentTick;
    if (!SentinelEngine.canDisrupt(s.sentinel, tick)) return;
    set({
      session: {
        ...s,
        sentinel: SentinelEngine.disrupt(s.sentinel, toolVersion, tick),
      },
    });
    SoundEngine.proxyCrunch();
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'SENTINEL BLINDED',
      body: 'AI-Disrupter dropped its read and cleared any pending countermeasure.',
      ttl: 3000,
    });
  },

  setHackedServer: (id) => {
    set((s) => ({
      servers: s.servers.map((srv) =>
        srv.id === id ? { ...srv, hacked: true } : srv,
      ),
    }));
    // Harvest the routing table: reveal up to 2 of the hacked server's
    // neighbours as fully discovered. Cheap and satisfying — every hack
    // visibly grows your map.
    const server = get().servers.find((srv) => srv.id === id);
    if (!server) return;
    const discovered = new Set(get().discoveredServerIds);
    const scannerLevel = usePlayerStore.getState().hardware.scanner;
    const harvested = DiscoveryEngine.harvestFromHack(
      server,
      discovered,
      get().servers,
      scannerLevel,
    );
    harvested.forEach((nbId) => get().discoverServer(nbId));
  },

  lockSideChannel: (serverId, channelId, untilTick) =>
    set((s) => ({
      servers: s.servers.map((srv) =>
        srv.id === serverId
          ? {
              ...srv,
              sideChannelCooldowns: {
                ...srv.sideChannelCooldowns,
                [channelId]: untilTick,
              },
            }
          : srv,
      ),
    })),

  hardenServer: (id) =>
    set((s) => ({
      servers: s.servers.map((srv) => {
        if (srv.id !== id) return srv;
        const cap = 5;
        const nextSec = Math.min(
          5,
          srv.securityLevel + (Math.random() < 0.5 ? 1 : 0),
        ) as 1 | 2 | 3 | 4 | 5;
        return {
          ...srv,
          proxies: Math.min(cap, srv.proxies + 1),
          passwordStrength: Math.min(cap, srv.passwordStrength + 1),
          securityLevel: nextSec,
        };
      }),
    })),

  decayHardening: () =>
    set((s) => ({
      servers: s.servers.map((srv) => {
        const baseline = WORLD_SERVERS.find((b) => b.id === srv.id);
        if (!baseline) return srv;
        const nextProxies = Math.max(baseline.proxies, srv.proxies - 1);
        const nextPw = Math.max(baseline.passwordStrength, srv.passwordStrength - 1);
        const nextSec = Math.max(
          baseline.securityLevel,
          srv.securityLevel,
        ) as 1 | 2 | 3 | 4 | 5;
        if (
          nextProxies === srv.proxies &&
          nextPw === srv.passwordStrength &&
          nextSec === srv.securityLevel
        ) {
          return srv;
        }
        return {
          ...srv,
          proxies: nextProxies,
          passwordStrength: nextPw,
          securityLevel: nextSec,
        };
      }),
    })),

  softenServer: (id) =>
    set((s) => ({
      servers: s.servers.map((srv) => {
        if (srv.id !== id) return srv;
        // Floor at the hand-tuned baseline, not at 1 — otherwise an
        // AI-Disrupter farm can permanently sink a vanilla server below
        // its designed difficulty and break the world's spec.
        const baseline = WORLD_SERVERS.find((b) => b.id === id);
        const proxyFloor = baseline?.proxies ?? 1;
        const pwFloor = baseline?.passwordStrength ?? 1;
        const secFloor = (baseline?.securityLevel ?? 1) as
          | 1 | 2 | 3 | 4 | 5;
        const nextSec = Math.max(secFloor, srv.securityLevel) as 1 | 2 | 3 | 4 | 5;
        return {
          ...srv,
          proxies: Math.max(proxyFloor, srv.proxies - 1),
          passwordStrength: Math.max(pwFloor, srv.passwordStrength - 1),
          securityLevel: nextSec,
        };
      }),
    })),

  discoverServer: (id) => {
    const existing = get().discoveredServerIds;
    if (existing.includes(id)) return;
    if (!get().servers.find((srv) => srv.id === id)) return;
    set({ discoveredServerIds: [...existing, id] });
    SoundEngine.scannerComplete();
  },

  /**
   * Lift the discovery fog off everything at once.
   *
   * Deliberately not a loop over `discoverServer`: that fires the scanner
   * chime per host, and two dozen of them stacked on one frame is a noise
   * incident rather than a reveal. One state write, one sound.
   */
  worldSeed: 0,

  setWorldSeed: (seed) => {
    set({ worldSeed: seed });
    setWorldSeed(seed);
    // Rebuild the identity population for the new world (owners are drawn from
    // it). Every seed change — roll, restore, hardReset — flows through here.
    refreshIdentityWorld(get().servers, seed);
  },

  recordMutations: {},

  editRecord: (identityId, field, value) => {
    set((s) => {
      const cur = s.recordMutations[identityId] ?? {};
      return {
        recordMutations: {
          ...s.recordMutations,
          [identityId]: { ...cur, [field]: value },
        },
      };
    });
    setRecordMutations(get().recordMutations);
    // The record now reads differently — drop the file cache so a database host
    // re-renders the edited record on the next look.
    FileSystemEngine.clearCache();
  },

  hydrateRecordMutations: (overlay) => {
    set({ recordMutations: overlay });
    setRecordMutations(overlay);
    FileSystemEngine.clearCache();
  },

  // Math.random is right here: a new identity should get a world nobody can
  // predict, and this fires on an explicit player action rather than on a
  // schedule, so nothing downstream depends on it being reproducible.
  rollWorldSeed: () => {
    get().setWorldSeed(Math.floor(Math.random() * 0x7fffffff));
  },

  revealAllServers: () => {
    const all = get().servers.map((s) => s.id);
    if (all.length === get().discoveredServerIds.length) return;
    set({ discoveredServerIds: all });
    SoundEngine.scannerComplete();
  },

  setServerPosition: (id, x, y) => {
    // Ignore unknown ids so a stale drag can never conjure a phantom entry.
    if (!get().servers.some((srv) => srv.id === id)) return;
    set((s) => ({
      layout: { ...s.layout, [id]: { x: Math.round(x), y: Math.round(y) } },
    }));
  },

  resetLayout: () => set({ layout: {} }),

  startProbe: (id, currentTick) => {
    const state = get();
    if (state.probe) return false; // one probe at a time
    if (state.discoveredServerIds.includes(id)) return false;
    // Must be within scanner range — UI should prevent this, but defend.
    const range = DiscoveryEngine.rangeForLevel(
      usePlayerStore.getState().hardware.scanner,
    );
    const ghosts = DiscoveryEngine.computeGhosts(
      state.servers,
      new Set(state.discoveredServerIds),
      range,
    );
    if (!ghosts.has(id)) return false;
    const duration = DiscoveryEngine.probeTicksForLevel(
      usePlayerStore.getState().hardware.scanner,
    );
    set({
      probe: {
        serverId: id,
        startedAtTick: currentTick,
        durationTicks: duration,
        elapsedMs: 0,
      },
    });
    SoundEngine.scannerProbe();
    return true;
  },

  cancelProbe: () => set({ probe: null }),

  tickProbe: (currentTick) => {
    const { probe } = get();
    if (!probe) return;
    // Tick-based completion — driven by the game loop, which is paused-gated,
    // so a paused clock can never complete a probe. This is the path that
    // guarantees completion even if NetMap (the wall-clock heartbeat) is
    // closed mid-probe.
    if (currentTick - probe.startedAtTick >= probe.durationTicks) {
      set({ probe: null });
      get().discoverServer(probe.serverId);
    }
  },

  advanceProbe: (deltaMs) => {
    const { probe } = get();
    if (!probe) return;
    const elapsedMs = probe.elapsedMs + deltaMs;
    if (elapsedMs >= probe.durationTicks * 500) {
      set({ probe: null });
      get().discoverServer(probe.serverId);
      return;
    }
    set({ probe: { ...probe, elapsedMs } });
  },

  applyWorldExpansion: (diff) => {
    if (diff.newServers.length === 0 && diff.anchorPatches.length === 0) return;
    set((s) => {
      // Patch anchors first — add the new cluster head as a connection.
      const patched = s.servers.map((srv) => {
        const patches = diff.anchorPatches.filter((p) => p.anchorId === srv.id);
        if (patches.length === 0) return srv;
        const merged = new Set([
          ...srv.connections,
          ...patches.flatMap((p) => p.addConnectionIds),
        ]);
        return { ...srv, connections: Array.from(merged) };
      });
      // Then append new servers.
      return { servers: [...patched, ...diff.newServers] };
    });
  },

  startHack: (missionId, currentTick) => {
    const route = get().selectedRoute;
    if (route.length < 2) return;
    const targetId = route[route.length - 1]!;
    const target = get().servers.find((s) => s.id === targetId);
    if (!target) return;

    // A shell easter egg cannot be on screen while a breach starts. The FX
    // engine already refuses to *fire* one mid-hack; this covers the case where
    // a cue was already running when the player hit CONNECT, and it ignores
    // every uninterruptible flag — the exception protects a joke, never the run.
    useFxStore.getState().cancel();

    // Connecting = claiming: any rival racing to this target stands down.
    get().cancelRivalFor(targetId);

    // Hops you have a way into — a live foothold OR a held, non-cold credential.
    // Either lets you bend that relay's logging on the way through, so it slows
    // the trace hard while a random hop barely helps (account-on-hop). Temporary
    // by design: the discount comes and goes with the foothold/credential.
    const ps = usePlayerStore.getState();
    const controlledHops = route
      .slice(1, -1)
      .filter((id) =>
        TraceEngine.hopControlled(
          get().servers.find((s) => s.id === id)?.backdoor,
          ps.credentialFor(id),
          currentTick,
        ),
      ).length;
    // Consume a one-shot trace mult from GHOST_7's "deal" if pending —
    // e.g. -20% for accepting her route-swap variant.
    const ghostMult =
      useNemesisStore.getState().consumePendingTraceMult() ?? 1;
    // Reusing worn hops the FSB has fingerprinted speeds the trace — routing
    // through monitored nodes is a real, escalating cost.
    const histogram = useNemesisStore.getState().hopHistogram;
    const familiarity = routeFamiliarityMultiplier(route, histogram);
    const monitoredHops = route.filter(
      (id) => id !== 'gateway' && isHopMonitored(id, histogram),
    );
    // Who else is on the wire right now: neutral operators sitting on your
    // hops are cover to hide inside, rivals racing you are a tip-off. Both are
    // read at connect time — the map you looked at IS the map you get.
    const npcs = get().npcAgents;
    const coverMult = AgentEngine.coverMultiplier(route, npcs);
    const coveredHops = AgentEngine.coveredHops(route, npcs);
    // Persistent heat from past close calls makes every fresh hack hotter;
    // gateway encryption silicon pulls the other way.
    const heat = usePlayerStore.getState().heat;
    const encryption = usePlayerStore.getState().hardware.encryption;
    // A regional blackout you (or the world) knocked out earlier runs the whole
    // route cooler while the lights are out — self-made planned cover.
    const blackoutMult = TraceEngine.blackoutMitigation(
      route,
      get().activeBlackouts(currentTick),
    );
    const speed =
      TraceEngine.getTraceSpeed(target.securityLevel) *
      TraceEngine.routeMitigation(route.length, controlledHops) *
      ghostMult *
      familiarity *
      coverMult *
      blackoutMult *
      TraceEngine.heatMultiplier(heat) *
      TraceEngine.encryptionMitigation(encryption);

    // A host that has noticed your past footprints starts you hot — it's on
    // alert until you scrub those logs. Derived from server.logs so it survives
    // saves and clears the moment you scrub via the LogViewer.
    const preload = LogEngine.preloadFor(target.logs);

    // You were already inside: a live foothold from a prior breach lets you
    // skip the front-door bypass (proxies + password) and drop straight to
    // access. Skipping the hot mid-breach phases is its own trace discount.
    const skipBypass = BackdoorEngine.isLive(target.backdoor, currentTick);
    // Re-entering through the previous owner's back door is the kind of thing the
    // Phantom Node arc is watching for (an action-gate flag for later beats).
    if (skipBypass) usePlotStore.getState().setFlag('usedBackdoor');

    // A banked layer skip is spent at connect, not at the proxy screen — the
    // player commits to this breach, and bailing before the front door still
    // costs the skip. Consuming here also keeps ProxyBreaker a pure reader.
    //
    // But only when there is a front door to thin. A live foothold sends
    // Connecting straight to `access`, so ProxyBreaker never mounts; a host
    // with no proxies has nothing to take off. Charging in either case would
    // burn a code the player never got to use.
    const proxyLayersSkipped =
      !skipBypass && target.proxies > 0
        ? useCheatStore.getState().consumeLayerSkip()
        : 0;

    // This target's personality — decides Sentinel presence / start heat here,
    // and (in later slices) the LAN gate and phishing wariness.
    const archetypeProfile = ArchetypeEngine.profileFor(target);

    // The kit you bring: the picker's selection, or a best-affordable default.
    // usableSoftware filters to it while the session is live.
    const player = usePlayerStore.getState();
    const loadout = player.pendingLoadout ?? player.defaultLoadout();

    // Stealth window (narrow scope): a foothold re-entry or a phish-presolved
    // entry starts COLD — the trace doesn't climb until the first tamper. A loud
    // break-in is armed from connect and traces immediately, as before.
    const targetCred = player.credentialFor(targetId);
    const coldEntry =
      skipBypass ||
      TraceEngine.isCredentialLive(targetCred, currentTick) ||
      player.isMaintainerPhished(targetId, currentTick);

    const session: HackSession = {
      id: `sess-${Date.now()}`,
      missionId,
      targetServerId: targetId,
      bounceRoute: [...route],
      startedAt: Date.now(),
      startedAtTick: currentTick,
      phase: 'connecting',
      traceProgress: preload,
      traceSpeed: speed,
      connected: true,
      logsCleaned: [],
      accessGranted: false,
      phaseProgress: 0,
      skipBypass,
      proxyLayersSkipped,
      coveredHops,
      objectiveDone: false,
      // Loud entry → armed now; cold entry → arms on the first tamper.
      traceArmed: !coldEntry,
      // Whether this target fields an Adaptive Sentinel — and how hot it boots —
      // is decided by its archetype, not its raw security level (Fortress &
      // Adaptive defend; Adaptive boots hotter). A previously-phished maintainer
      // still boots it half-blind.
      sentinel: archetypeProfile.hasSentinel
        ? SentinelEngine.initial({
            blindSpot: usePlayerStore
              .getState()
              .isMaintainerPhished(targetId, currentTick),
            startBias: archetypeProfile.sentinelStartBias,
          })
        : undefined,
      loadout,
    };
    set({
      session,
      trace: { ...INITIAL_TRACE },
      warnedAt40: false,
      warnedAt70: false,
      warnedBail: false,
    });
    // The picker selection is consumed — next hack re-defaults unless re-picked.
    player.setPendingLoadout(null);
    SoundEngine.startAmbient();
    if (session.sentinel) maybeSentinelIntro(target.name);
    if (skipBypass) {
      const left = BackdoorEngine.remainingTicks(target.backdoor, currentTick);
      useUIStore.getState().pushToast({
        kind: 'info',
        title: 'FOOTHOLD ACTIVE',
        body: `You're still inside ${target.name} — front-door bypass skipped. Door stays warm ~${left}t (scrub your logs to keep it).`,
        ttl: 5000,
      });
    }
    if (preload > 0) {
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'HOST ON ALERT',
        body: `${target.name} noticed your old logs — breach starts at ${Math.round(preload)}% trace. Scrub them next time.`,
        ttl: 5000,
      });
    }
    if (monitoredHops.length > 0) {
      const pct = Math.round((familiarity - 1) * 100);
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'MONITORED ROUTE',
        body: `${monitoredHops.length} worn hop${monitoredHops.length === 1 ? '' : 's'} on this route — trace +${pct}%. GHOST_7 knows this path. Vary it.`,
        ttl: 5000,
      });
    }
  },

  setPhase: (phase) => {
    // Working the front door is a tamper — trip the stealth window on a cold
    // entry (a foothold jump straight to `access` stays cold: reading is free).
    if (phase === 'proxies' || phase === 'password') get().armTrace();
    // trace_transfer: reaching access on the payer's bank IS the deed — you read
    // the transfer trail. Open the delivery channel so the receiver's record can
    // be delivered from wherever it lives.
    let traceTransferMissionId: string | null = null;
    if (phase === 'access') {
      const sess = get().session;
      if (sess && !sess.accessGranted && sess.missionId) {
        const m = useGameStore
          .getState()
          .missions.find((x) => x.id === sess.missionId);
        if (m?.type === 'trace_transfer' && m.targetServerId === sess.targetServerId) {
          traceTransferMissionId = m.id;
        }
      }
    }
    set((s) => {
      if (!s.session) return s;
      // The moment you're granted access you drop an implant — it's a hacker's
      // first move, so a foothold is planted here regardless of whether the job
      // is ever finished. Only on the FRESH transition into access (guarded by
      // the prior accessGranted) so re-entering the phase doesn't keep bumping
      // the expiry. Detection (logs noticed) or GHOST_7 still close it.
      const freshAccess = phase === 'access' && !s.session.accessGranted;
      const servers = freshAccess
        ? s.servers.map((srv) =>
            srv.id === s.session!.targetServerId
              ? { ...srv, backdoor: BackdoorEngine.plant(s.currentTick) }
              : srv,
          )
        : s.servers;
      return {
        servers,
        session: {
          ...s.session,
          phase,
          phaseProgress: 0,
          accessGranted: phase === 'access' || s.session.accessGranted,
          // Reading the transfer trail is the trace_transfer deed.
          objectiveDone: traceTransferMissionId ? true : s.session.objectiveDone,
        },
      };
    });
    // Open the [AWAITING PAYLOAD] channel for the traced-transfer contract now
    // that the trail's been read (side effect, outside the set updater).
    if (traceTransferMissionId) {
      useGameStore.getState().requestDelivery(traceTransferMissionId);
    }
  },

  setPhaseProgress: (p) =>
    set((s) =>
      s.session
        ? { session: { ...s.session, phaseProgress: Math.min(100, p) } }
        : s,
    ),

  cleanLog: (serverId) =>
    set((s) =>
      s.session
        ? {
            session: {
              ...s.session,
              logsCleaned: s.session.logsCleaned.includes(serverId)
                ? s.session.logsCleaned
                : [...s.session.logsCleaned, serverId],
            },
          }
        : s,
    ),

  disconnect: (clean) => {
    const { session } = get();
    if (!session) return;
    const uncleaned = session.bounceRoute.filter(
      (id) => id !== 'gateway' && !session.logsCleaned.includes(id),
    );
    SoundEngine.stopAmbient();

    if (clean && uncleaned.length === 0) {
      // Successful disconnect.
      const elapsedTicks = Math.max(
        0,
        get().currentTick - session.startedAtTick,
      );
      // Capture first-breach BEFORE setHackedServer flips the flag below.
      const target = get().servers.find((s) => s.id === session.targetServerId);
      const completion = session.accessGranted
        ? {
            targetServerId: session.targetServerId,
            missionId: session.missionId,
            elapsedTicks,
            firstBreach: !target?.hacked,
            objectiveDone: !!session.objectiveDone,
          }
        : null;
      set({
        session: { ...session, phase: 'complete', connected: false },
        trace: { ...INITIAL_TRACE },
        lastCompletion: completion,
      });
      if (completion) {
        get().setHackedServer(session.targetServerId);
        SoundEngine.missionComplete();
      }
    } else {
      // Trace escalation begins. A forced disconnect is a close call — it
      // raises persistent heat, and once you're running hot the FSB seizes
      // your best tool (a burn) instead of letting it slide.
      const player = usePlayerStore.getState();
      player.addHeat(18);
      if (usePlayerStore.getState().heat >= 85) {
        player.burnBestSoftware();
      }
      set({
        session: { ...session, connected: false, phase: 'complete' },
        trace: {
          active: true,
          progress: 0,
          currentNodeIndex: session.bounceRoute.length - 1,
          gatewaySeized: false,
        },
      });
    }
  },

  abandonHack: () => {
    const { session } = get();
    if (!session) return;
    SoundEngine.stopAmbient();

    // Pre-breach: nothing was touched — clean bail straight back to desktop.
    if (session.phase === 'connecting') {
      set({
        session: null,
        trace: { ...INITIAL_TRACE },
        warnedAt40: false,
        warnedAt70: false,
      });
      return;
    }

    // Breached, then bailed. Stamp an access log on the target unless it was
    // already scrubbed this session. The source the admin sees is the last
    // bounce hop before the target. No escalation here — the log is the
    // consequence, and it only bites once it's noticed (deferred). Come back
    // via the LogViewer and scrub it before then and there's no cost at all.
    const { servers, currentTick } = get();
    const target = servers.find((s) => s.id === session.targetServerId);
    const alreadyScrubbed = session.logsCleaned.includes(session.targetServerId);

    // Bailing still banks your work: a completed deed / first-breach counts even
    // on a sloppy exit — the only difference from a clean disconnect is the
    // unscrubbed footprint stamped below (and its deferred heat). Captured
    // before setHackedServer flips `hacked`.
    const completion = session.accessGranted
      ? {
          targetServerId: session.targetServerId,
          missionId: session.missionId,
          elapsedTicks: Math.max(0, currentTick - session.startedAtTick),
          firstBreach: !target?.hacked,
          objectiveDone: !!session.objectiveDone,
        }
      : null;

    if (target && !alreadyScrubbed) {
      const hopBeforeTarget =
        session.bounceRoute[session.bounceRoute.length - 2];
      const sourceIp =
        servers.find((s) => s.id === hopBeforeTarget)?.ip ?? 'unknown';
      const severity = LogEngine.severityFor({
        accessGranted: session.accessGranted,
        securityLevel: target.securityLevel,
      });
      const entry: LogEntry = {
        id: `log-${session.id}`,
        timestamp: currentTick,
        sourceIp,
        action: session.accessGranted
          ? 'root shell — session abandoned, logs left'
          : 'unauthorised connection — dropped',
        deleted: false,
        player: true,
        severity,
        // Stamp the route so a pursuer can walk it if this footprint is noticed.
        route: [...session.bounceRoute],
        noticeAtTick: LogEngine.noticeAtTick({
          writtenTick: currentTick,
          severity,
          securityLevel: target.securityLevel,
        }),
      };
      set({
        servers: appendServerLog(servers, session.targetServerId, entry),
      });
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'ACCESS LOG LEFT',
        body: `Unscrubbed footprint on ${target.name}. Reconnect via LogViewer to wipe it before an admin notices.`,
        ttl: 5000,
      });
    }

    set({
      session: { ...session, connected: false, phase: 'complete' },
      trace: { ...INITIAL_TRACE },
      warnedAt40: false,
      warnedAt70: false,
      warnedBail: false,
      lastCompletion: completion,
    });
    // Mark the box breached + harvest its routing table, same as a clean exit —
    // you were inside regardless of how you left.
    if (session.accessGranted) get().setHackedServer(session.targetServerId);
  },

  backHackHop: () => {
    const { trace, session } = get();
    // Only meaningful mid-escalation — the session persists after a forced
    // disconnect, which is exactly what makes retreating through it possible.
    if (!trace.active || !session) return;
    const nextNode = TraceEngine.nextBackHackNode(
      session.bounceRoute,
      session.logsCleaned,
    );
    if (!nextNode) return;

    const logsCleaned = [...session.logsCleaned, nextNode];
    const remaining = TraceEngine.uncleanedHops(
      session.bounceRoute,
      logsCleaned,
    ).length;

    if (remaining === 0) {
      // Whole route scrubbed in time — the trace loses the thread. Gateway
      // safe; the heat from the close call (added at disconnect) still stands.
      SoundEngine.missionComplete();
      set({
        session: { ...session, logsCleaned },
        trace: { ...trace, active: false },
      });
      useUIStore.getState().pushToast({
        kind: 'success',
        title: 'TRACE SHAKEN',
        body: 'You scrubbed every hop before it landed — the trace lost you. Gateway safe.',
        ttl: 4500,
      });
    } else {
      // One hop down — next tick climbs slower. Keep going.
      SoundEngine.proxyBypassed();
      set({ session: { ...session, logsCleaned } });
    }
  },

  resetSession: () => {
    // A new identity gets a clean record overlay — the previous run's edits do
    // not carry into a fresh world. Push it to the engine too.
    setRecordMutations({});
    set((s) => ({
      session: null,
      selectedRoute: [],
      trace: { ...INITIAL_TRACE },
      warnedAt40: false,
      warnedAt70: false,
      warnedBail: false,
      probe: null,
      tracers: [],
      recordMutations: {},
      blackouts: {},
      scannerBoost: null,
      discoveredServerIds: [...INITIAL_DISCOVERED],
      // A new identity gets the stock map back, hand-arranged nodes included.
      layout: {},
      // Drop any procgen-spawned servers and their anchor patches so a new
      // identity boots with the hand-placed core map only.
      servers: WORLD_SERVERS.map((srv) => ({ ...srv, logs: [] })),
      // Stop NPC drift references from pointing at vanished procgen nodes.
      npcAgents: s.npcAgents.map((npc) => {
        const stillExists = (id: string) =>
          WORLD_SERVERS.some((srv) => srv.id === id);
        return {
          ...npc,
          currentNodeId: stillExists(npc.currentNodeId)
            ? npc.currentNodeId
            : 'darknet-void',
          targetNodeId: stillExists(npc.targetNodeId)
            ? npc.targetNodeId
            : 'darknet-shade',
        };
      }),
    }));
  },

  tickTrace: (delta) => {
    const { session } = get();
    if (!session || !session.connected) return;
    // Stealth window: a cold entry's trace doesn't climb until it's armed by the
    // first tamper. Until then, reading around is genuinely free.
    if (!session.traceArmed) return;
    const tick = get().currentTick;
    // Live rate: the base (security × route, fixed at connect) escalates the
    // longer you dwell and runs hotter mid-breach than while handshaking.
    const elapsed = tick - session.startedAtTick;
    let rate = TraceEngine.effectiveSpeed(
      session.traceSpeed,
      elapsed,
      session.phase,
    );
    // A fired sentinel TRACE SURGE accelerates the trace for its window.
    if (session.sentinel && tick < session.sentinel.surgeUntilTick) {
      rate *= SURGE_MULT;
    }
    // One of the previous owner's hooks can freeze the climb outright.
    // Deliberately read HERE and not folded into `session.traceSpeed` at
    // connect: that value is frozen for the session, so a window baked into it
    // would still be holding long after it expired — and the countdown the
    // player is watching would be a lie.
    if (useCheatStore.getState().isTraceImmune(tick)) rate = 0;
    const next = TraceEngine.tick(session.traceProgress, rate * delta);
    const state = get();
    if (next >= 40 && !state.warnedAt40) {
      SoundEngine.traceWarning();
      set({ warnedAt40: true });
    }
    if (next >= 70 && !state.warnedAt70) {
      SoundEngine.traceWarning();
      set({ warnedAt70: true });
    }
    // Loud, actionable "get out" nudge before the point of no return. Above
    // ~90% the per-tick climb can outrun a reaction, so 75% is the last honest
    // window to bail without being caught.
    if (next >= 75 && !state.warnedBail) {
      SoundEngine.traceWarning();
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'TRACE CRITICAL · 75%',
        body: 'Bail now [ESC] — the trace is about to close. Push on and a forced disconnect starts an escalation.',
        ttl: 4000,
      });
      set({ warnedBail: true });
    }
    set({ session: { ...session, traceProgress: next } });

    // The sentinel reads the clock: dwelling on a live connection feeds it, and
    // any telegraphed countermeasure fires once its warning tick has elapsed.
    if (session.sentinel && next < 100) {
      if (elapsed > 0 && elapsed % DWELL_TELL_INTERVAL === 0) {
        get().feedSentinel('dwell');
      }
      get().fireSentinelIfReady();
    }

    if (next >= 100) {
      // Forced disconnect, escalation begins.
      get().disconnect(false);
    }
  },

  tickTraceEscalation: () => {
    const { trace, session } = get();
    if (!trace.active) return;
    const uncleaned = session
      ? TraceEngine.uncleanedHops(session.bounceRoute, session.logsCleaned)
          .length
      : 1;
    // Every hop the player back-hacks drops this step; scrubbing them all stops
    // the escalation entirely (the trace loses the thread). Safety net in case
    // the route is somehow clean here — shake the trace rather than keep ticking.
    if (session && uncleaned === 0) {
      set({ trace: { ...trace, active: false } });
      // Shaking a live trace off IS the trace escape the stat counts. Nothing
      // ever called recordTraceEscape(), so the counter sat at 0 forever and
      // the "Ghosted" achievement was unobtainable.
      usePlayerStore.getState().recordTraceEscape();
      return;
    }
    // Softer than Uplink's brutal escalation — gives the player a window
    // to back-hack a hop and clean logs before gateway seizure.
    // Encryption silicon buys you time here too — this IS the trace against
    // your own gateway, which is what the hardware claims to resist.
    // The immunity hook holds here too — this IS the trace, and freezing it
    // only while connected would make the window stop meaning anything at the
    // exact moment it matters most.
    const immune = useCheatStore.getState().isTraceImmune(get().currentTick);
    const step = immune
      ? 0
      : TraceEngine.escalationStep(uncleaned) *
        TraceEngine.encryptionMitigation(
          usePlayerStore.getState().hardware.encryption,
        );
    const nextProgress = Math.min(100, trace.progress + step);
    if (nextProgress >= 100) {
      // A banked life is spent instead of the gateway. It buys a second chance,
      // not safety: the trace is shaken and the run continues, and the next
      // seizure costs the box unless another life is banked.
      //
      // Deliberately does NOT call recordTraceEscape(), and not because a cheat
      // was involved — the mark is soft and a compromised run still earns every
      // other trophy. The rule is that an achievement fires when its condition
      // is genuinely met however the state got there: `motherlode` unlocks
      // "Liquid" because the wallet really does hold ¢50k. "Ghosted" is
      // *escaped a trace*, and this is not that. The trace reached 100%; the
      // consequence was voided. Nobody escaped anything.
      if (useCheatStore.getState().consumeExtraLife()) {
        set({ trace: { ...trace, progress: 0, active: false } });
        useUIStore.getState().pushToast({
          kind: 'event',
          title: 'HOOK — LIFE SPENT',
          body: 'The gateway should be gone. It is not. One fewer next time.',
          ttl: 6000,
        });
        return;
      }
      SoundEngine.gatewaySeized();
      set({
        trace: { ...trace, progress: 100, gatewaySeized: true, active: false },
      });
    } else {
      set({ trace: { ...trace, progress: nextProgress } });
    }
  },

  tickNpcs: (currentTick) => {
    if (currentTick % 8 !== 0) return;
    const servers = get().servers;
    let scooped: string | null = null;
    set((s) => ({
      npcAgents: s.npcAgents.map((npc) => {
        const nextProgress = npc.progress + 0.18;
        if (nextProgress < 1) return { ...npc, progress: nextProgress };

        // Arrived at targetNodeId.
        const arrivedAt = npc.targetNodeId;

        // A rival that reached its contract target scoops it — the store cancels
        // the rival on connect, so if it's still racing the player never claimed.
        if (npc.raceTargetId && arrivedAt === npc.raceTargetId) {
          scooped = npc.raceMissionId ?? null;
          const here = servers.find((sv) => sv.id === arrivedAt);
          const nb = here?.connections[0] ?? arrivedAt;
          return {
            ...npc,
            currentNodeId: arrivedAt,
            targetNodeId: nb,
            progress: 0,
            raceMissionId: undefined,
            raceTargetId: undefined,
          };
        }

        // A rival mid-route steps along the shortest path; a drifter wanders.
        const here = servers.find((sv) => sv.id === arrivedAt);
        const neighbours = here?.connections ?? [npc.currentNodeId];
        const candidate = npc.raceTargetId
          ? RivalEngine.nextHopToward(servers, arrivedAt, npc.raceTargetId) ??
            neighbours[0] ??
            arrivedAt
          : neighbours[Math.floor(Math.random() * neighbours.length)] ?? arrivedAt;
        return { ...npc, currentNodeId: arrivedAt, targetNodeId: candidate, progress: 0 };
      }),
    }));
    if (scooped) set({ scoopedMissionId: scooped });
  },

  setMapMark: (mark) => set({ mapMark: mark }),

  tickMapMark: (currentTick) => {
    const mark = get().mapMark;
    if (mark && currentTick >= mark.untilTick) set({ mapMark: null });
  },

  induceBlackout: (centerId, currentTick) => {
    const center = get().servers.find((s) => s.id === centerId);
    if (!center) return;
    const until = currentTick + BLACKOUT_WINDOW;
    // Region = the utility node plus its direct neighbours (1 hop).
    const region = [centerId, ...center.connections];
    set((s) => {
      const next = { ...s.blackouts };
      region.forEach((id) => {
        // Extend, never shorten — re-inducing refreshes the window.
        next[id] = Math.max(next[id] ?? 0, until);
      });
      return { blackouts: next };
    });
    // Knocking out the grid is loud — it costs heat, so the cover isn't free.
    usePlayerStore.getState().addHeat(BLACKOUT_HEAT);
  },

  activeBlackouts: (currentTick) => {
    const out = new Set<string>();
    const b = get().blackouts;
    for (const id in b) {
      if (currentTick < (b[id] ?? 0)) out.add(id);
    }
    return out;
  },

  tickBlackouts: (currentTick) => {
    const b = get().blackouts;
    let changed = false;
    const next: Record<string, number> = {};
    for (const id in b) {
      if (currentTick < (b[id] ?? 0)) next[id] = b[id]!;
      else changed = true;
    }
    if (changed) set({ blackouts: next });
  },

  boostScanner: (bonus, currentTick) => {
    const until = currentTick + SCANNER_BOOST_WINDOW;
    set((s) => {
      const cur = s.scannerBoost;
      // Refresh: take the longer window and the larger bonus.
      if (cur && cur.untilTick > currentTick) {
        return {
          scannerBoost: {
            untilTick: Math.max(cur.untilTick, until),
            bonus: Math.max(cur.bonus, bonus),
          },
        };
      }
      return { scannerBoost: { untilTick: until, bonus } };
    });
  },

  activeScannerBonus: (currentTick) => {
    const b = get().scannerBoost;
    return b && currentTick < b.untilTick ? b.bonus : 0;
  },

  tickScannerBoost: (currentTick) => {
    const b = get().scannerBoost;
    if (b && currentTick >= b.untilTick) set({ scannerBoost: null });
  },

  tickLogNotices: (currentTick) => {
    const { servers } = get();
    // Cheap early-out: only touch state if something is actually due.
    const due = servers.some((s) =>
      s.logs.some(
        (l) =>
          LogEngine.stillNoticeable(l) &&
          l.noticeAtTick !== undefined &&
          currentTick >= l.noticeAtTick,
      ),
    );
    if (!due) return;

    let heatGained = 0;
    const noticedHosts: string[] = [];
    // Footprints noticed on this pass, with the host that caught them — the
    // employer side of a bounty (Uplink's ConsequenceGenerator::ComputerHacked).
    const freshlyNoticed: Array<{ server: WorldServer; log: LogEntry }> = [];
    const nextServers = servers.map((s) => {
      let hostNoticed = false;
      const logs = s.logs.map((l) => {
        if (
          LogEngine.stillNoticeable(l) &&
          l.noticeAtTick !== undefined &&
          currentTick >= l.noticeAtTick
        ) {
          // A cheap scrub left a gap rather than nothing: the host still spots
          // that its records were touched, at a fraction of the cost of an
          // untouched print. The top two rungs never reach here at all.
          const anomaly = !!l.deleted;
          const weight =
            (l.severity ?? 0) * (anomaly ? LogEngine.ANOMALY_SEVERITY_MULT : 1);
          heatGained += LogEngine.heatFor(weight);
          hostNoticed = true;
          freshlyNoticed.push({ server: s, log: l });
          return { ...l, noticed: true };
        }
        return l;
      });
      if (hostNoticed) noticedHosts.push(s.name);
      // A host that catches you hardens itself AND pulls any foothold you left —
      // detecting the intrusion is exactly how they find and close the back door.
      return hostNoticed
        ? {
            ...s,
            logs,
            securityLevel: bumpSecurity(s.securityLevel),
            backdoor: undefined,
          }
        : { ...s, logs };
    });

    // A serious footprint noticed while you're already hot escalates beyond the
    // routine heat bump: an FSB pursuer takes the "trace this intruder" job and
    // starts walking your saved route (the elite layer, per the augment-not-
    // replace decision). Rank scales with heat, so a hot agent draws an elite
    // tracer that can undelete. One per footprint (idempotent on log id).
    const heat = usePlayerStore.getState().heat;
    const newTracers: TracerState[] = [];
    if (heat >= TRACER_HEAT_THRESHOLD) {
      const existing = new Set(get().tracers.map((t) => t.id));
      for (const s of nextServers) {
        for (const l of s.logs) {
          if (
            l.player &&
            l.noticed &&
            l.route &&
            (l.severity ?? 0) >= TRACER_SERIOUS_SEVERITY &&
            !existing.has(`tracer-${l.id}`)
          ) {
            newTracers.push(TracerEngine.spawn(`tracer-${l.id}`, l.route, heat, currentTick));
          }
        }
      }
    }

    set({
      servers: nextServers,
      tracers: newTracers.length ? [...get().tracers, ...newTracers] : get().tracers,
    });
    if (heatGained > 0) usePlayerStore.getState().addHeat(heatGained);

    // The host doesn't just harden — it posts a contract. Deliberately at the
    // ordinary notice threshold, not the elite tracer's heat gate: this is the
    // visible, actionable layer in front of that one, and its whole value is
    // that the player can see it coming and do something about it.
    for (const { server, log } of freshlyNoticed) {
      useGameStore.getState().postBounty({
        logId: log.id,
        reportedById: server.id,
        reportedByName: server.name,
        employer: server.owner,
        severity: log.severity ?? 0,
        securityLevel: server.securityLevel,
      });
    }
    if (noticedHosts.length > 0) {
      SoundEngine.traceWarning();
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'FOOTPRINT NOTICED',
        body: `${noticedHosts.join(', ')} flagged your old access logs — heat +${heatGained}. That host is on alert now.`,
        ttl: 6000,
      });
    }
    if (newTracers.length > 0) {
      SoundEngine.traceWarning();
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'TRACER DISPATCHED',
        body: `An FSB tracer took the contract and is walking one of your old routes home. Scrub the hops (LogViewer) before it reaches your gateway.`,
        ttl: 7000,
      });
    }
  },

  tickTracers: (currentTick) => {
    const tracers = get().tracers;
    if (tracers.length === 0) return;
    const servers = get().servers;
    // A route hop's state as the pursuer sees it: the worst-for-them of that
    // host's player logs (an unscrubbed log lets them through; all-deleted stops
    // an ordinary pursuer; an overwrite diverts them).
    const stateOf = (id: string) => {
      const host = servers.find((s) => s.id === id);
      const logs = (host?.logs ?? []).filter((l) => l.player);
      if (logs.length === 0) return 'none' as const;
      if (logs.some((l) => !l.deleted && !l.overwritten)) return 'clean' as const;
      if (logs.some((l) => l.overwritten)) return 'overwritten' as const;
      return 'deleted' as const;
    };
    let caught = false;
    // Bounty pursuits whose trail went cold: the player shook a hunter somebody
    // was paying. Nothing ever un-deletes a player's logs, so a stall on a
    // bounty tracer is permanent in practice — resolving it now makes the win
    // legible instead of leaving the contract hanging in limbo forever.
    const shaken: string[] = [];
    const advanced = tracers.map((t) => TracerEngine.advance(t, currentTick, stateOf));
    const survivors = advanced.filter((t) => {
      if (t.caught) {
        caught = true;
        return false; // retire — consequence applied below
      }
      if (t.bountyId && t.stalledAt) {
        shaken.push(t.bountyId);
        return false;
      }
      return true;
    });
    for (const bountyId of shaken) {
      useGameStore.getState().resolveBountySurvived(bountyId);
      // Their contract is dead, so put them back on the wire as ordinary traffic.
      get().cancelRivalFor('gateway');
    }
    if (caught) {
      // A tracer walked a route all the way home — open the legal ladder
      // (warning → fine → raid). A residual heat bump on top; the case is the
      // real consequence now. Severity scales with how hot the catch was.
      const heat = usePlayerStore.getState().heat;
      usePlayerStore.getState().addHeat(TRACER_CAUGHT_HEAT);
      useLegalStore
        .getState()
        .openCase(Math.max(0.4, Math.min(1, heat / 100)), currentTick);
    }
    set({ tracers: survivors });
  },

  scrubServerLogs: (serverId) => {
    // WHAT KIND of hole you leave is decided by the scrubber you own — Uplink's
    // ladder changed the evidence, not the clock. Read from owned+runnable
    // rather than the session loadout: the LogViewer reconnect happens outside a
    // hack, where there is no loadout to consult.
    const hw = usePlayerStore.getState().hardware;
    const best = [...usePlayerStore.getState().software]
      .filter((t) => t.category === 'log_deleter' && RequirementsEngine.canRun(t, hw))
      .sort((a, b) => b.version - a.version)[0];
    const kind = LogEngine.evidenceFor(best?.version);
    set((s) => ({
      servers: s.servers.map((srv) =>
        srv.id === serverId
          ? {
              ...srv,
              logs: srv.logs.map((l) => {
                if (!l.player) return l;
                // A fresh print gets scrubbed; an already-scrubbed one is
                // UPGRADED if the current tool is better, so buying v4 is a
                // reason to go back and tidy up early, sloppy work.
                if (!l.deleted) {
                  return { ...l, deleted: true, evidence: kind };
                }
                const better = LogEngine.bestEvidence(l.evidence, kind);
                return better === l.evidence ? l : { ...l, evidence: better };
              }),
            }
          : srv,
      ),
    }));
    // No evidence, no contract — but only while nobody has taken the job yet.
    useGameStore.getState().cancelBountiesFor(serverId);
  },

  overwriteServerLogs: (serverId, decoyIp) => {
    set((s) => ({
      servers: s.servers.map((srv) =>
        srv.id === serverId
          ? {
              ...srv,
              // Falsify every live player print here: retarget the source to the
              // decoy and mark it overwritten. Survives an elite pursuer's
              // undelete and diverts an ordinary tracer onto the decoy.
              logs: srv.logs.map((l) =>
                l.player && !l.deleted ? LogEngine.falsify(l, decoyIp) : l,
              ),
            }
          : srv,
      ),
    }));
    // Falsifying works even after pickup — the hunter is now working somebody
    // else's problem. That is what makes LogForge the premium answer rather than
    // just a faster scrub.
    useGameStore.getState().divertBountiesFor(serverId, decoyIp);
  },

  closeAllBackdoors: () => {
    const live = get().servers.filter((srv) => srv.backdoor).length;
    if (live > 0) {
      set((s) => ({
        servers: s.servers.map((srv) =>
          srv.backdoor ? { ...srv, backdoor: undefined } : srv,
        ),
      }));
    }
    return live;
  },

  consumeCompletion: () => {
    const c = get().lastCompletion;
    if (c) set({ lastCompletion: null });
    return c;
  },
}));

// Publish the live server list to data/servers so getServerById() can resolve
// procgen nodes (cloud/IoT/exchange) that only ever exist at runtime. Without
// this the hack UI, phishing and cold-approach overlays all resolved their
// target from the hand-placed WORLD_SERVERS only, found nothing for a spawned
// node, and rendered against a missing server while the trace — computed by the
// engine from the *live* store — kept climbing. Kept in sync on every change to
// the servers reference (hardening, logs, spawns, load, reset); the reference
// guard keeps this off the hot per-tick path.
publishRuntimeServers(useNetworkStore.getState().servers);
let lastPublishedServers = useNetworkStore.getState().servers;
useNetworkStore.subscribe((state) => {
  if (state.servers !== lastPublishedServers) {
    lastPublishedServers = state.servers;
    publishRuntimeServers(state.servers);
    // The bank set / world size may have changed with the server list (procgen
    // expansion). setIdentityWorld no-ops unless the signature actually moved.
    refreshIdentityWorld(state.servers, state.worldSeed);
  }
});

/**
 * Push the current world into the identity engine: population size scales with
 * the world (per §10 seed-scaling, not a fixed count), and financial records
 * attach to the live bank servers.
 */
function refreshIdentityWorld(servers: WorldServer[], seed: number): void {
  setIdentityWorld(seed, {
    size: Math.max(DEFAULT_POPULATION, servers.length * 4),
    bankServerIds: servers.filter((s) => s.type === 'bank').map((s) => s.id),
  });
}

// Seed the identity world at boot so a fresh run (seed 0, never rolled) still
// has a populated graph with real bank ids behind every host.
refreshIdentityWorld(useNetworkStore.getState().servers, useNetworkStore.getState().worldSeed);

/** Nudge a host one security notch tighter, capped at mil-grade. */
function bumpSecurity(level: SecurityLevel): SecurityLevel {
  return Math.min(5, level + 1) as SecurityLevel;
}

// Helpers used by other slices
export function appendServerLog(
  servers: WorldServer[],
  serverId: string,
  entry: LogEntry,
): WorldServer[] {
  return servers.map((s) =>
    s.id === serverId ? { ...s, logs: [...s.logs, entry] } : s,
  );
}
