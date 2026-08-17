import { useGameStore } from '../store/gameStore';
import { useNetworkStore } from '../store/networkStore';
import { usePlayerStore } from '../store/playerStore';
import { useUIStore } from '../store/uiStore';
import { useNemesisStore } from '../store/nemesisStore';
import { useCheatStore } from '../store/cheatStore';
import { useLegalStore } from '../store/legalStore';
import { useFinanceStore } from '../store/financeStore';
import { usePlotStore } from '../store/plotStore';
import { setPlayerRapSheet } from './FileSystemEngine';
import { useEggStore } from '../store/eggStore';
import type { SaveMark } from '../types/cheat';
import { defaultStorage, type StorageLike } from './storage';
import { ObituaryEngine, type Obituary } from './ObituaryEngine';
import { EthicsEngine } from './EthicsEngine';

// ─────────────────────────────────────────────────────────────────────────────
// Storage layout (v2, multi-slot)
//
//   phantomnode_manifest_v2   → SlotManifest  { activeSlotId, slots: SlotMeta[] }
//   phantomnode_slot_v2_<id>  → SaveBlob      (per-slot payload, version bumped)
//
// Legacy layout (v1, single key) — migrated on first access:
//   phantomnode_save_v1       → SaveBlob (v:1)
// ─────────────────────────────────────────────────────────────────────────────

const LEGACY_SAVE_KEY = 'phantomnode_save_v1';
const MANIFEST_KEY = 'phantomnode_manifest_v2';
/**
 * The graveyard lives in its OWN key, outside every slot payload.
 *
 * This is the load-bearing decision of the obituary feature: `hardReset` wipes
 * the run, and the whole point of a headstone is that it outlives the identity
 * it belongs to. Put it in a `SaveBlob` and the feature deletes itself on the
 * first reroll — which is also the first time anyone would look for it.
 */
const GRAVEYARD_KEY = 'phantomnode_graveyard_v1';
const SLOT_PREFIX = 'phantomnode_slot_v2_';

const slotKey = (id: string) => `${SLOT_PREFIX}${id}`;

const MINUTES_PER_DAY = 60 * 24;
/** Same day math as GameOver.tsx so the load list matches the in-game display. */
const dayCountFromTick = (tick: number) =>
  Math.max(1, Math.floor(tick / MINUTES_PER_DAY));

/** Lightweight metadata shown in a load list without parsing the full blob. */
export interface SlotMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  tick: number;
  dayCount: number;
  credits: number;
  rating: number;
  faction: ReturnType<typeof usePlayerStore.getState>['faction'];
  /**
   * Whether this run used the previous owner's debug hooks.
   *
   * Carried on the metadata rather than read from the blob so the load list can
   * badge a slot without parsing the payload — a player should be able to tell
   * an honest run from a sandbox run BEFORE loading one. Absent on pre-hook
   * slots, which read as clean.
   */
  mark?: SaveMark;
}

interface SlotManifest {
  activeSlotId: string | null;
  slots: SlotMeta[];
}

interface SaveBlob {
  v: 2;
  game: {
    clock: { tick: number; speed: number; paused: boolean };
    credits: number;
    missions: ReturnType<typeof useGameStore.getState>['missions'];
    activeMission: ReturnType<typeof useGameStore.getState>['activeMission'];
    leads?: ReturnType<typeof useGameStore.getState>['leads'];
    news: ReturnType<typeof useGameStore.getState>['news'];
    mail: ReturnType<typeof useGameStore.getState>['mail'];
    /** Remembered per-app window geometry. Absent on pre-prefs saves. */
    windowPrefs?: ReturnType<typeof useGameStore.getState>['windowPrefs'];
  };
  player: {
    hardware: ReturnType<typeof usePlayerStore.getState>['hardware'];
    software: ReturnType<typeof usePlayerStore.getState>['software'];
    rating: number;
    /** Hidden ethics axis. Absent on pre-ethics saves → loads as 0. */
    ethics?: number;
    /**
     * The rung the scene has already remarked on (#327). Absent on saves from
     * before the telegraph → derived from the standing on load, so an existing
     * identity is never told about a crossing it has already lived through.
     */
    announcedRung?: number;
    /** How many times the scene has spoken up — rotates the voice. */
    standingRemarks?: number;
    /** Your own rap sheet. Absent on pre-rap-sheet saves → clean record. */
    convictions?: ReturnType<typeof usePlayerStore.getState>['convictions'];
    faction: ReturnType<typeof usePlayerStore.getState>['faction'];
    completedMissions: string[];
    stocks: ReturnType<typeof usePlayerStore.getState>['stocks'];
    vault: ReturnType<typeof usePlayerStore.getState>['vault'];
    totalHacks: number;
    totalTraceEscapes: number;
    /**
     * Obituary counters. Absent on pre-graveyard saves → load as 0, so an
     * existing run starts counting from now rather than inventing a history.
     */
    peopleBurned?: number;
    systemsDestroyed?: number;
    highSecBreaches?: number;
    achievements: string[];
    mastery?: ReturnType<typeof usePlayerStore.getState>['mastery'];
    heat?: number;
    credentials?: ReturnType<typeof usePlayerStore.getState>['credentials'];
    giftedSoftwareIds?: string[];
    exfiltratedFiles?: string[];
    /** Collected soundtrack. Absent on pre-soundcard saves. */
    unlockedTrackIds?: string[];
    pretextFlags?: ReturnType<typeof usePlayerStore.getState>['pretextFlags'];
    /** Cold-approach progress. Absent on pre-Cold-Approach saves. */
    coldImages?: ReturnType<typeof usePlayerStore.getState>['coldImages'];
    /** Reconstructions in progress. Absent on pre-part-3 saves. */
    coldJobs?: ReturnType<typeof usePlayerStore.getState>['coldJobs'];
    /** Captured Intel seen set. Absent on pre-Intel saves. */
    capturedIntel?: ReturnType<typeof usePlayerStore.getState>['capturedIntel'];
    capturedFacts?: ReturnType<typeof usePlayerStore.getState>['capturedFacts'];
    /** Banked non-login cold-approach doors. Absent on pre-part-2 saves. */
    coldPayouts?: ReturnType<typeof usePlayerStore.getState>['coldPayouts'];
    /** Power-user shell aliases. Absent on pre-shell saves. */
    shellAliases?: ReturnType<typeof usePlayerStore.getState>['shellAliases'];
  };
  network: {
    servers: ReturnType<typeof useNetworkStore.getState>['servers'];
    discoveredServerIds?: string[];
    /** Player-arranged NetMap positions. Absent on pre-layout saves. */
    layout?: ReturnType<typeof useNetworkStore.getState>['layout'];
    /** Player-caused record edits. Absent on pre-identity-graph saves. */
    recordMutations?: ReturnType<typeof useNetworkStore.getState>['recordMutations'];
    /** Live pursuers walking your routes. Absent on pre-pursuer saves. */
    tracers?: ReturnType<typeof useNetworkStore.getState>['tracers'];
    /**
     * Seed for generated host content. Absent on pre-seed saves, which load as
     * 0 — the world every save used to share, so an existing run keeps the
     * exact shelves it has been playing with.
     */
    worldSeed?: number;
    /** Active ICS blackouts (serverId → clear-tick). Absent on pre-ICS saves. */
    blackouts?: ReturnType<typeof useNetworkStore.getState>['blackouts'];
    /** Active satellite scanner boost. Absent on pre-aerospace saves. */
    scannerBoost?: ReturnType<typeof useNetworkStore.getState>['scannerBoost'];
  };
  /**
   * GHOST_7's memory of you. Absent on pre-nemesis-persistence saves, which
   * used to mean route wear, hostility and the whole story ladder silently
   * reset on every reload (and beats could re-fire).
   */
  nemesis?: {
    hopHistogram: Record<string, number>;
    linkHistogram: Record<string, number>;
    observedHacks: number;
    hostility: number;
    contacted: boolean;
    mockedAt7: boolean;
    retaliated: boolean;
    patchedAt18: boolean;
    endgameAt25: boolean;
    mockedFinale: boolean;
    counterStrike: ReturnType<typeof useNemesisStore.getState>['counterStrike'];
    pendingNextSessionTraceMult: number | null;
    /** The shell's `elbereth` ward. Absent on saves that predate it. */
    wardActive?: boolean;
  };
  /** The legal ladder's live case. Absent on pre-pursuer-ladder saves → clear. */
  legal?: {
    stage: import('../store/legalStore').LegalState['stage'];
    severity: number;
    fineAmount: number;
    transitionTick: number;
    raidAtTick: number | null;
  };
  /**
   * The gateway's upkeep clock. Absent on pre-finance saves, which restore with
   * an unscheduled meter — the first tick schedules the bill forward, so an old
   * save is never charged for the time before the meter existed and never
   * arrives instantly overdue.
   */
  finance?: {
    dueTick: number;
    arrears: number;
    warned: boolean;
    /** Absent on slice-1 saves → reads as zero, i.e. full grace restored. */
    missedCycles?: number;
    /** Absent before borrowing existed → no loan, and the ratchet re-seeds. */
    principal?: number;
    creditRating?: number;
  };
  /** Season-1 plot state. Absent on pre-plot saves → the arc starts fresh. */
  plot?: {
    started: boolean;
    pending: import('../engine/PlotEngine').ScheduledBeat[];
    fired: string[];
    loyalty: -1 | 0 | 1;
    raceVars: { backdoorControl: number; purgeProgress: number };
    flags: Record<string, boolean>;
  };
  /**
   * The previous owner's debug hooks. Absent on pre-hook saves, which restore
   * as an unmarked run with nothing used — an old save is not retroactively
   * accused of something it never did.
   */
  cheats?: {
    usedCodeIds: string[];
    boardInstalled: boolean;
    mark: SaveMark;
    /** Live effect windows. Absolute ticks, so they survive a reload intact. */
    traceImmuneUntilTick?: number | null;
    extraLives?: number;
    pendingLayerSkips?: number;
    provokedGhost?: boolean;
  };
  /**
   * The shell's own easter eggs. Absent on pre-egg saves, which load with an
   * empty collection — a run that predates the feature has not found anything,
   * and pretending otherwise would hand a player a collection they never
   * played for.
   *
   * Deliberately its own key rather than a field on `cheats`: the two
   * collections are different authors and different prices, and a shell joke
   * must never be able to reach the honesty mark.
   */
  eggs?: {
    foundEggIds: string[];
    sudoCount?: number;
  };
}

// A v1 blob is structurally identical to v2 apart from the version tag, so we
// accept either shape when reading a payload (legacy migration + old exports).
type AnyBlob = SaveBlob | (Omit<SaveBlob, 'v'> & { v: 1 });

/** Injectable sources so tests stay deterministic; production uses the real ones. */
export interface PersistenceDeps {
  storage: StorageLike;
  now: () => number;
  newId: () => string;
}

let deps: PersistenceDeps = {
  storage: defaultStorage(),
  now: () => Date.now(),
  newId: () => `slot-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
};

// Snapshot / restore ──────────────────────────────────────────────────────────

/** Build a v2 blob from the current live stores. */
function snapshot(): SaveBlob {
  const game = useGameStore.getState();
  const player = usePlayerStore.getState();
  const network = useNetworkStore.getState();
  return {
    v: 2,
    game: {
      clock: game.clock,
      credits: game.credits,
      missions: game.missions,
      activeMission: game.activeMission,
      leads: game.leads,
      news: game.news,
      mail: game.mail,
      windowPrefs: game.windowPrefs,
    },
    player: {
      hardware: player.hardware,
      software: player.software,
      rating: player.rating,
      ethics: player.ethics,
      announcedRung: player.announcedRung,
      standingRemarks: player.standingRemarks,
      convictions: player.convictions,
      faction: player.faction,
      completedMissions: player.completedMissions,
      stocks: player.stocks,
      vault: player.vault,
      totalHacks: player.totalHacks,
      totalTraceEscapes: player.totalTraceEscapes,
      peopleBurned: player.peopleBurned,
      systemsDestroyed: player.systemsDestroyed,
      highSecBreaches: player.highSecBreaches,
      // Unlocked achievements live in the UI store; keep them on the blob's
      // `player.achievements` channel so the on-disk shape stays stable.
      achievements: useUIStore.getState().achievements,
      mastery: player.mastery,
      heat: player.heat,
      credentials: player.credentials,
      giftedSoftwareIds: player.giftedSoftwareIds,
      exfiltratedFiles: player.exfiltratedFiles,
      unlockedTrackIds: player.unlockedTrackIds,
      pretextFlags: player.pretextFlags,
      coldImages: player.coldImages,
      coldJobs: player.coldJobs,
      capturedIntel: player.capturedIntel,
      capturedFacts: player.capturedFacts,
      coldPayouts: player.coldPayouts,
      shellAliases: player.shellAliases,
    },
    network: {
      servers: network.servers,
      discoveredServerIds: network.discoveredServerIds,
      layout: network.layout,
      worldSeed: network.worldSeed,
      recordMutations: network.recordMutations,
      tracers: network.tracers,
      blackouts: network.blackouts,
      scannerBoost: network.scannerBoost,
    },
    nemesis: (() => {
      const n = useNemesisStore.getState();
      return {
        hopHistogram: n.hopHistogram,
        linkHistogram: n.linkHistogram,
        observedHacks: n.observedHacks,
        hostility: n.hostility,
        contacted: n.contacted,
        mockedAt7: n.mockedAt7,
        retaliated: n.retaliated,
        patchedAt18: n.patchedAt18,
        endgameAt25: n.endgameAt25,
        mockedFinale: n.mockedFinale,
        counterStrike: n.counterStrike,
        pendingNextSessionTraceMult: n.pendingNextSessionTraceMult,
        wardActive: n.wardActive,
      };
    })(),
    legal: (() => {
      const l = useLegalStore.getState();
      return {
        stage: l.stage,
        severity: l.severity,
        fineAmount: l.fineAmount,
        transitionTick: l.transitionTick,
        raidAtTick: l.raidAtTick,
      };
    })(),
    finance: (() => {
      const f = useFinanceStore.getState();
      return {
        dueTick: f.dueTick,
        arrears: f.arrears,
        warned: f.warned,
        missedCycles: f.missedCycles,
        principal: f.principal,
        creditRating: f.creditRating,
      };
    })(),
    plot: (() => {
      const p = usePlotStore.getState();
      return {
        started: p.started,
        pending: p.pending,
        fired: p.fired,
        loyalty: p.loyalty,
        raceVars: p.raceVars,
        flags: p.flags,
      };
    })(),
    cheats: (() => {
      const c = useCheatStore.getState();
      return {
        usedCodeIds: c.usedCodeIds,
        boardInstalled: c.boardInstalled,
        mark: c.mark,
        traceImmuneUntilTick: c.traceImmuneUntilTick,
        extraLives: c.extraLives,
        pendingLayerSkips: c.pendingLayerSkips,
        provokedGhost: c.provokedGhost,
      };
    })(),
    eggs: (() => {
      const e = useEggStore.getState();
      return { foundEggIds: e.foundEggIds, sudoCount: e.sudoCount };
    })(),
  };
}

/**
 * Apply a save blob to the live stores. Preserves every field-level backfill
 * from the original v1 loader (scanner, vault, mastery, heat, discovered
 * defaults, session:null, etc.) and accepts both v1 and v2 payloads.
 */
function restore(blob: AnyBlob): void {
  useGameStore.setState({
    clock: blob.game.clock,
    credits: blob.game.credits,
    missions: blob.game.missions,
    activeMission: blob.game.activeMission,
    // Leads are additive — an old save (no leads) simply starts with an empty
    // Investigation board.
    leads: blob.game.leads ?? [],
    news: blob.game.news,
    mail: blob.game.mail,
    // Pre-prefs saves load with an empty map — apps open at their defaults
    // until moved/resized once, exactly as before.
    windowPrefs: blob.game.windowPrefs ?? {},
    booted: true,
  });
  usePlayerStore.setState({
    // Backfill scanner field on old saves so the discovery system has
    // something to read from day one.
    hardware: {
      ...blob.player.hardware,
      scanner: blob.player.hardware.scanner ?? 1,
      // Old saves predate the traffic monitor — start them on the stock board.
      sensor: blob.player.hardware.sensor ?? 0,
      // Old saves predate the GPU axis — default to "no discrete GPU".
      gpu: blob.player.hardware.gpu ?? 0,
      // Pre-soundcard saves load onto the stock board: no audio hardware.
      soundcard: blob.player.hardware.soundcard ?? 0,
      // Pre-motion-sensor saves have no proximity dial — the base of the axis.
      motion: blob.player.hardware.motion ?? 0,
    },
    software: blob.player.software,
    rating: blob.player.rating,
    ethics: blob.player.ethics ?? 0,
    // A pre-telegraph save is caught up rather than caught out: the scene has
    // implicitly already remarked on wherever this identity stands.
    announcedRung:
      blob.player.announcedRung ?? EthicsEngine.rungIndexFor(blob.player.ethics ?? 0),
    standingRemarks: blob.player.standingRemarks ?? 0,
    convictions: blob.player.convictions ?? [],
    faction: blob.player.faction,
    completedMissions: blob.player.completedMissions,
    stocks: blob.player.stocks,
    vault: blob.player.vault ?? [],
    totalHacks: blob.player.totalHacks,
    totalTraceEscapes: blob.player.totalTraceEscapes,
    peopleBurned: blob.player.peopleBurned ?? 0,
    systemsDestroyed: blob.player.systemsDestroyed ?? 0,
    highSecBreaches: blob.player.highSecBreaches ?? 0,
    // Spread over a full default so old saves missing a newer category
    // (e.g. social_engineering) are backfilled rather than left undefined.
    mastery: {
      proxy_bypass: 0,
      password_cracker: 0,
      log_deleter: 0,
      access_terminal: 0,
      bank_wash: 0,
      social_engineering: 0,
      lan_infil: 0,
      ...(blob.player.mastery ?? {}),
    },
    heat: blob.player.heat ?? 0,
    credentials: blob.player.credentials ?? [],
    giftedSoftwareIds: blob.player.giftedSoftwareIds ?? [],
    exfiltratedFiles: blob.player.exfiltratedFiles ?? [],
    unlockedTrackIds: blob.player.unlockedTrackIds ?? [],
    pretextFlags: blob.player.pretextFlags ?? [],
    coldImages: blob.player.coldImages ?? [],
    coldJobs: blob.player.coldJobs ?? [],
    capturedIntel: blob.player.capturedIntel ?? [],
    capturedFacts: blob.player.capturedFacts ?? [],
    coldPayouts: blob.player.coldPayouts ?? [],
    shellAliases: blob.player.shellAliases ?? {},
  });
  // Republish the rap sheet to the file system (setState doesn't run the store
  // action that would). The world-seed adoption below clears the cache, so the
  // Criminal DB rebuilds with the restored record.
  setPlayerRapSheet(blob.player.convictions ?? []);
  useNetworkStore.setState({
    servers: blob.network.servers,
    session: null,
    selectedRoute: [],
    discoveredServerIds: blob.network.discoveredServerIds ?? [
      'gateway',
      'isp-alpha',
      'isp-beta',
      'darknet-void',
    ],
    // Pre-layout saves simply load with the stock arrangement.
    layout: blob.network.layout ?? {},
    // Pre-pursuer saves have no tracers in flight.
    tracers: blob.network.tracers ?? [],
    // Pre-ICS saves have no blackouts lit.
    blackouts: blob.network.blackouts ?? {},
    // Pre-aerospace saves have no satellite boost running.
    scannerBoost: blob.network.scannerBoost ?? null,
  });
  // Adopt the run's world seed through the store action, not the setState
  // above — the action is what republishes it to FileSystemEngine and drops
  // the outgoing run's built shelves. Setting the field alone would leave the
  // previous world's files cached under the new save.
  useNetworkStore.getState().setWorldSeed(blob.network.worldSeed ?? 0);
  // Replay the player's record edits on top of the regenerated world. Must come
  // after the seed adoption above (which rebuilds the base population); a
  // pre-identity-graph save simply loads with an empty overlay.
  useNetworkStore.getState().hydrateRecordMutations(blob.network.recordMutations ?? {});
  // GHOST_7 remembers across sessions. A pre-nemesis save has no record, so
  // reset to a clean slate rather than inheriting the outgoing run's grudge.
  const n = blob.nemesis;
  useNemesisStore.setState(
    n
      ? {
          hopHistogram: n.hopHistogram ?? {},
          linkHistogram: n.linkHistogram ?? {},
          observedHacks: n.observedHacks ?? 0,
          hostility: n.hostility ?? 0,
          contacted: !!n.contacted,
          mockedAt7: !!n.mockedAt7,
          retaliated: !!n.retaliated,
          patchedAt18: !!n.patchedAt18,
          endgameAt25: !!n.endgameAt25,
          mockedFinale: !!n.mockedFinale,
          counterStrike: n.counterStrike ?? {
            active: false,
            disabledSoftwareId: null,
            untilTick: 0,
          },
          pendingNextSessionTraceMult: n.pendingNextSessionTraceMult ?? null,
          wardActive: !!n.wardActive,
        }
      : {
          hopHistogram: {},
          linkHistogram: {},
          observedHacks: 0,
          hostility: 0,
          contacted: false,
          mockedAt7: false,
          retaliated: false,
          patchedAt18: false,
          endgameAt25: false,
          mockedFinale: false,
          counterStrike: {
            active: false,
            disabledSoftwareId: null,
            untilTick: 0,
          },
          pendingNextSessionTraceMult: null,
          wardActive: false,
        },
  );

  // The legal ladder's outstanding case survives a reload — you can't dodge the
  // reckoning by quitting. A pre-ladder save restores clear.
  const lg = blob.legal;
  useLegalStore.setState(
    lg
      ? {
          stage: lg.stage,
          severity: lg.severity,
          fineAmount: lg.fineAmount,
          transitionTick: lg.transitionTick,
          raidAtTick: lg.raidAtTick,
        }
      : { stage: 'clear', severity: 0, fineAmount: 0, transitionTick: 0, raidAtTick: null },
  );

  const fin = blob.finance;
  useFinanceStore.setState(
    fin
      ? {
          dueTick: fin.dueTick,
          arrears: fin.arrears,
          warned: fin.warned,
          // A slice-1 save has no counter; restoring it as 0 hands the player
          // their grace back rather than seizing a part on the next bill.
          missedCycles: fin.missedCycles ?? 0,
          principal: fin.principal ?? 0,
          // Absent on a pre-borrowing save: 0 re-seeds from live reputation on
          // the next tick, so nobody loses standing they had already earned.
          creditRating: fin.creditRating ?? 0,
        }
      : // Pre-finance save: unscheduled, so the next tick schedules the first
        // bill forward rather than backdating one onto a player who never owed it.
        { dueTick: 0, arrears: 0, warned: false, missedCycles: 0, principal: 0, creditRating: 0 },
  );

  // The Phantom Node arc resumes where it left off. A pre-plot save starts the
  // arc fresh (unstarted) rather than mid-scene.
  const pl = blob.plot;
  usePlotStore.setState(
    pl
      ? {
          started: pl.started,
          pending: pl.pending ?? [],
          fired: pl.fired ?? [],
          loyalty: pl.loyalty ?? 0,
          raceVars: pl.raceVars ?? { backdoorControl: 0, purgeProgress: 0 },
          flags: pl.flags ?? {},
        }
      : {
          started: false,
          pending: [],
          fired: [],
          loyalty: 0,
          raceVars: { backdoorControl: 0, purgeProgress: 0 },
          flags: {},
        },
  );

  // A save from before the hooks existed restores clean: nothing used, no
  // board, unmarked. The mark accuses a run of something it did, so it must
  // never be inherited or invented.
  const c = blob.cheats;
  useCheatStore.setState({
    usedCodeIds: c?.usedCodeIds ?? [],
    boardInstalled: !!c?.boardInstalled,
    mark: c?.mark ?? 'clean',
    traceImmuneUntilTick: c?.traceImmuneUntilTick ?? null,
    extraLives: c?.extraLives ?? 0,
    pendingLayerSkips: c?.pendingLayerSkips ?? 0,
    provokedGhost: !!c?.provokedGhost,
  });

  // The shell collection. A save from before the eggs existed restores empty —
  // it never found any, and a collection handed over rather than played for is
  // not a collection.
  useEggStore.setState({
    foundEggIds: blob.eggs?.foundEggIds ?? [],
    sudoCount: blob.eggs?.sudoCount ?? 0,
  });

  // Restore unlocked achievements BEFORE the next tick's checkAchievements()
  // runs — otherwise every earned trophy re-fires as a fresh toast on load.
  // Drop any stale toasts from the outgoing session so nothing bleeds across.
  useUIStore.setState({
    achievements: blob.player.achievements ?? [],
    toasts: [],
  });
}

/** Derive slot metadata from a blob (never parses the full blob at list time). */
function metaFromBlob(
  blob: SaveBlob,
  base: Pick<SlotMeta, 'id' | 'name' | 'createdAt'>,
  updatedAt: number,
): SlotMeta {
  return {
    id: base.id,
    name: base.name,
    createdAt: base.createdAt,
    updatedAt,
    tick: blob.game.clock.tick,
    dayCount: dayCountFromTick(blob.game.clock.tick),
    credits: blob.game.credits,
    rating: blob.player.rating,
    faction: blob.player.faction,
    mark: blob.cheats?.mark ?? 'clean',
  };
}

// Manifest helpers ──────────────────────────────────────────────────────────────

function readManifest(): SlotManifest {
  const raw = deps.storage.getItem(MANIFEST_KEY);
  if (!raw) return { activeSlotId: null, slots: [] };
  try {
    const m = JSON.parse(raw) as SlotManifest;
    if (!m || !Array.isArray(m.slots)) return { activeSlotId: null, slots: [] };
    return m;
  } catch {
    return { activeSlotId: null, slots: [] };
  }
}

function writeManifest(m: SlotManifest): void {
  deps.storage.setItem(MANIFEST_KEY, JSON.stringify(m));
}

function readBlob(id: string): AnyBlob | null {
  const raw = deps.storage.getItem(slotKey(id));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AnyBlob;
  } catch {
    return null;
  }
}

/**
 * One-shot migration: if a legacy v1 save exists and no v2 manifest is present,
 * import it as a single active slot named "Recovered Session". Re-running is a
 * no-op (guarded by the manifest already existing).
 */
function migrateIfNeeded(): void {
  if (deps.storage.getItem(MANIFEST_KEY) !== null) return; // already migrated
  const legacy = deps.storage.getItem(LEGACY_SAVE_KEY);
  if (legacy === null) return; // nothing to migrate

  try {
    const blob = JSON.parse(legacy) as AnyBlob;
    const id = deps.newId();
    const ts = deps.now();
    // Normalise to v2 on disk so future reads are uniform.
    const v2: SaveBlob = { ...blob, v: 2 } as SaveBlob;
    deps.storage.setItem(slotKey(id), JSON.stringify(v2));
    const meta = metaFromBlob(v2, { id, name: 'Recovered Session', createdAt: ts }, ts);
    writeManifest({ activeSlotId: id, slots: [meta] });
  } catch {
    // Corrupt legacy blob — still write an empty manifest so we don't retry.
    writeManifest({ activeSlotId: null, slots: [] });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

export const Persistence = {
  /**
   * Override the injectable dependencies. Passing a partial merges over the
   * current deps. Primarily for tests (in-memory storage, fixed clock/id).
   */
  configure(partial: Partial<PersistenceDeps>): void {
    deps = { ...deps, ...partial };
  },

  /** Reset to real browser deps (localStorage + Date.now + random ids). */
  resetDeps(): void {
    deps = {
      storage: defaultStorage(),
      now: () => Date.now(),
      newId: () =>
        `slot-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    };
  },

  // ── The graveyard (cross-slot, survives hardReset) ───────────────────────

  /** Every headstone, newest first. Empty (never throwing) on a fresh install. */
  listGraveyard(): Obituary[] {
    try {
      const raw = deps.storage.getItem(GRAVEYARD_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as Obituary[]) : [];
    } catch {
      return [];
    }
  },

  /** Add a headstone, pruned to the engine's cap. Returns the new list. */
  addObituary(o: Obituary): Obituary[] {
    const next = ObituaryEngine.add(this.listGraveyard(), o);
    try {
      deps.storage.setItem(GRAVEYARD_KEY, JSON.stringify(next));
    } catch {
      /* storage full / unavailable — the run is over either way */
    }
    return next;
  },

  /** Wipe the graveyard. Only ever an explicit player choice, never a reset. */
  clearGraveyard(): void {
    try {
      deps.storage.removeItem(GRAVEYARD_KEY);
    } catch {
      /* ignore */
    }
  },

  // ── Slot listing / pointers ──────────────────────────────────────────────

  listSlots(): SlotMeta[] {
    migrateIfNeeded();
    return readManifest().slots.slice();
  },

  getActiveSlotId(): string | null {
    migrateIfNeeded();
    return readManifest().activeSlotId;
  },

  setActiveSlotId(id: string | null): void {
    migrateIfNeeded();
    const m = readManifest();
    if (id !== null && !m.slots.some((s) => s.id === id)) return;
    m.activeSlotId = id;
    writeManifest(m);
  },

  hasAnySave(): boolean {
    migrateIfNeeded();
    return readManifest().slots.length > 0;
  },

  // ── Slot CRUD ──────────────────────────────────────────────────────────────

  /**
   * Create a new slot from the current live stores, set it active, and return
   * its id.
   */
  createSlot(name: string): string {
    migrateIfNeeded();
    const m = readManifest();
    const id = deps.newId();
    const ts = deps.now();
    const blob = snapshot();
    deps.storage.setItem(slotKey(id), JSON.stringify(blob));
    const meta = metaFromBlob(blob, { id, name, createdAt: ts }, ts);
    m.slots.push(meta);
    m.activeSlotId = id;
    writeManifest(m);
    return id;
  },

  /**
   * Persist the current stores into a slot. Defaults to the active slot; if
   * none exists yet, transparently creates one named "Session". Returns success.
   */
  save(slotId?: string): boolean {
    try {
      migrateIfNeeded();
      const m = readManifest();
      const targetId = slotId ?? m.activeSlotId;

      if (!targetId || !m.slots.some((s) => s.id === targetId)) {
        // No active/known slot — create one so the auto-save callers keep working.
        this.createSlot('Session');
        return true;
      }

      const blob = snapshot();
      deps.storage.setItem(slotKey(targetId), JSON.stringify(blob));
      const idx = m.slots.findIndex((s) => s.id === targetId);
      const prev = m.slots[idx];
      m.slots[idx] = metaFromBlob(
        blob,
        { id: prev.id, name: prev.name, createdAt: prev.createdAt },
        deps.now(),
      );
      m.activeSlotId = targetId;
      writeManifest(m);
      return true;
    } catch {
      return false;
    }
  },

  /** Create a fresh named slot from the current stores. Returns its id. */
  saveAs(name: string): string {
    return this.createSlot(name);
  },

  /**
   * Load a slot into the live stores and mark it active. With no argument,
   * loads the active slot (back-compat behaviour). Returns success.
   */
  load(slotId?: string): boolean {
    try {
      migrateIfNeeded();
      const m = readManifest();
      const targetId = slotId ?? m.activeSlotId;
      if (!targetId) return false;
      const blob = readBlob(targetId);
      if (!blob) return false;
      restore(blob);
      if (m.activeSlotId !== targetId) {
        m.activeSlotId = targetId;
        writeManifest(m);
      }
      return true;
    } catch {
      return false;
    }
  },

  deleteSlot(slotId: string): boolean {
    migrateIfNeeded();
    const m = readManifest();
    const idx = m.slots.findIndex((s) => s.id === slotId);
    if (idx === -1) return false;
    m.slots.splice(idx, 1);
    deps.storage.removeItem(slotKey(slotId));
    if (m.activeSlotId === slotId) {
      m.activeSlotId = m.slots.length > 0 ? m.slots[0].id : null;
    }
    writeManifest(m);
    return true;
  },

  renameSlot(slotId: string, name: string): boolean {
    migrateIfNeeded();
    const m = readManifest();
    const meta = m.slots.find((s) => s.id === slotId);
    if (!meta) return false;
    meta.name = name;
    writeManifest(m);
    return true;
  },

  // ── Export / import ──────────────────────────────────────────────────────────

  /** Serialise a slot's payload to a portable string. Empty string if absent. */
  exportSlot(slotId: string): string {
    migrateIfNeeded();
    const raw = deps.storage.getItem(slotKey(slotId));
    return raw ?? '';
  },

  /**
   * Import a slot from an exported string under a fresh id (no collision even
   * if the source came from this same manifest). Returns the new slot id, or
   * empty string on parse failure.
   */
  importSlot(str: string, name?: string): string {
    migrateIfNeeded();
    try {
      const blob = JSON.parse(str) as AnyBlob;
      const v2: SaveBlob = { ...blob, v: 2 } as SaveBlob;
      const m = readManifest();
      const id = deps.newId();
      const ts = deps.now();
      deps.storage.setItem(slotKey(id), JSON.stringify(v2));
      const meta = metaFromBlob(
        v2,
        { id, name: name ?? 'Imported Session', createdAt: ts },
        ts,
      );
      m.slots.push(meta);
      writeManifest(m);
      return id;
    } catch {
      return '';
    }
  },

  // ── Back-compat surface (existing callers) ───────────────────────────────────

  /**
   * Legacy predicate — true if any save exists. Kept so App.tsx / Taskbar /
   * GameOver stay green.
   */
  hasSave(): boolean {
    return this.hasAnySave();
  },

  /**
   * Legacy clear — removes the active slot (and its blob). If nothing is
   * active, clears the whole store's slots. Also purges the legacy v1 key.
   */
  clear(): void {
    try {
      migrateIfNeeded();
      const m = readManifest();
      if (m.activeSlotId) {
        this.deleteSlot(m.activeSlotId);
      } else {
        for (const s of m.slots) deps.storage.removeItem(slotKey(s.id));
        writeManifest({ activeSlotId: null, slots: [] });
      }
      deps.storage.removeItem(LEGACY_SAVE_KEY);
    } catch {
      /* ignore */
    }
  },
};
