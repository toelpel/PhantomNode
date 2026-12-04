import { create } from 'zustand';
import type {
  AppType,
  GameClock,
  MailItem,
  Mission,
  MissionType,
  NewsItem,
  PlayerIdentity,
  WindowRect,
  WindowState,
} from '../types/game';
import type { Lead } from '../types/lead';
import { MISSIONS } from '../data/missions';
import { LeadEngine } from '../engine/LeadEngine';
import { RivalEngine } from '../engine/RivalEngine';
import * as SensorEngine from '../engine/SensorEngine';
import { SEED_NEWS } from '../data/news';
import { SEED_MAIL } from '../data/mail';
import { useNetworkStore } from './networkStore';
import { usePlayerStore } from './playerStore';
import { useUIStore } from './uiStore';
import { BountyEngine } from '../engine/BountyEngine';
import {
  BriefingEngine,
  type BriefingAnswer,
  type BriefingQuestion,
} from '../engine/BriefingEngine';
import { MissionEngine } from '../engine/MissionEngine';
import { EthicsEngine } from '../engine/EthicsEngine';
import { NetworkEngine } from '../engine/NetworkEngine';
import { getServerById } from '../data/servers';
import { getPopulation } from '../engine/IdentityEngine';
import { FileSystemEngine } from '../engine/FileSystemEngine';
import { checkAchievements } from '../engine/Achievements';
import { maybeFireWorldEvent } from '../engine/WorldEvents';
import { Persistence } from '../engine/Persistence';
import { BrokerMarket } from '../engine/BrokerMarket';
import {
  notifyNemesis,
  tickNemesis,
  nemesisOnFinaleAccept,
} from '../engine/Nemesis';
import { useNemesisStore } from './nemesisStore';
import { useLegalStore } from './legalStore';
import { useFinanceStore } from './financeStore';
import { usePlotStore } from './plotStore';
import { useIrcStore } from './ircStore';
import {
  cancelPending,
  crossed as crossedPeriod,
  ircReact,
  standingReact,
  tickIrc,
  trainerOnAccept,
  trainerOnComplete,
} from '../engine/IrcEngine';
import { beatFor as musicMailBeatFor } from '../engine/MusicMail';
import { trackById } from '../engine/MusicLibrary';
import { CHEAT_BOARD_MAIL } from '../engine/CheatBoardMail';
import { useCheatStore } from './cheatStore';
import { standingBeatFor } from '../data/standingMail';

interface GameState {
  clock: GameClock;
  credits: number;
  identity: PlayerIdentity;
  windows: WindowState[];
  /**
   * Last-used geometry per app. Written whenever a window is moved or resized,
   * and read by `openWindow` when a launcher-opened app has no explicit
   * geometry — so closing and reopening an app keeps the size/position you
   * left it at. Persisted with the save, so it survives a reload (per game).
   */
  windowPrefs: Partial<Record<AppType, WindowRect>>;
  activeApp: string | null;
  missions: Mission[];
  activeMission: Mission | null;
  /** Investigation Board — leads pulled from hacks; following one reveals a
   *  hidden target + spawns a linked contract. See LeadEngine. */
  leads: Lead[];
  news: NewsItem[];
  mail: MailItem[];
  booted: boolean;
  /**
   * Top-level screen the app renders. 'boot' plays the cold-start boot
   * sequence, 'menu' shows the gateway power-on StartMenu, 'playing' is the
   * live Desktop. `booted` is kept as a derived compatibility flag (true once
   * we've reached menu or playing) for readers that predate this machine.
   */
  appScreen: 'boot' | 'menu' | 'playing';
  _clockIntervalId: number | null;

  tick: () => void;
  setSpeed: (speed: number) => void;
  togglePause: () => void;

  openWindow: (
    app: AppType,
    title: string,
    opts?: Partial<WindowState>,
  ) => string;
  closeWindow: (id: string) => void;
  focusWindow: (id: string) => void;
  minimizeWindow: (id: string) => void;
  toggleMinimize: (id: string) => void;
  moveWindow: (id: string, x: number, y: number) => void;
  resizeWindow: (id: string, width: number, height: number) => void;
  isAppOpen: (app: AppType) => boolean;
  openOrFocusApp: (app: AppType) => void;
  toggleAppFromLauncher: (app: AppType) => void;

  addCredits: (n: number) => void;
  deductCredits: (n: number) => boolean;

  /**
   * A host that noticed your prints posts a contract to have you identified.
   * Idempotent per footprint — Uplink explicitly refused to re-post while a
   * machine was already under investigation, and without that a noisy night
   * spawns a dogpile. See `engine/BountyEngine`.
   */
  postBounty: (opts: {
    logId: string;
    reportedById: string;
    reportedByName: string;
    employer: string;
    severity: number;
    securityLevel: number;
  }) => boolean;
  /**
   * Advance every open bounty: once its pickup window closes, a named operator
   * accepts it and starts walking your route. One telegraph per pickup, never a
   * repeating alarm.
   */
  tickBounties: (currentTick: number) => void;
  /**
   * Counterplay 1 — you wiped the evidence before anyone took the job, so the
   * contract has nothing to rest on and dies. Deliberately ineffective once it's
   * been taken: the hunter already has what they need. That asymmetry is the
   * whole reason the pickup window exists. Returns how many died.
   */
  cancelBountiesFor: (serverId: string) => number;
  /**
   * Counterplay 2 — you falsified the evidence, so the contract resolves against
   * a decoy. Works even AFTER pickup, which is what makes LogForge the premium
   * answer rather than a faster scrub. Returns how many were diverted.
   */
  divertBountiesFor: (serverId: string, decoyIp: string) => number;
  /**
   * Counterplay 3 — outbid the employer and take the listing off the board.
   * Only while nobody has it. Credits solve what violence can't, and the
   * underground notices you paid.
   */
  buyOutBounty: (id: string) => { ok: boolean; cost: number };
  /**
   * Counterplay 4 — the hunter lost the trail. Pays standing and counts as a
   * trace escape: surviving the hunt is a win, not merely the absence of a loss.
   */
  resolveBountySurvived: (bountyId: string) => void;
  /**
   * Put one of the three questions to a contract's contact. Free, repeatable and
   * deterministic — reputation buys how straight the answer is, never whether you
   * may ask. Records that it was asked so the UI can show what you know.
   */
  askBriefing: (id: string, question: BriefingQuestion) => BriefingAnswer | null;
  acceptMission: (id: string) => void;
  /** Un-commit the active contract (back to open), if `id` is the active one. */
  dropActiveMission: (id: string) => void;
  /**
   * Negotiate a contract's terms before accepting (reputation buys money /
   * up-front payment). One negotiation per contract; an up-front win credits
   * immediately and is deducted from the completion payout. Returns whether the
   * ask landed.
   */
  negotiateMission: (id: string, choice: 'more' | 'half' | 'all') => boolean;
  completeMission: (id: string, elapsedTicks: number) => void;
  /** Resolve the Season-1 finale (number-race outcome + ethics flavour) into a
   *  diegetic ending (mail + news). Called when m-S1-finale completes. */
  resolveSeasonFinale: () => void;
  /** Apply a record-edit contract's edit on the registry host and complete it.
   *  Returns false if it's not a record-edit contract. */
  applyRecordEdit: (missionId: string) => boolean;
  /** frame_user: plant the contracted conviction on the innocent (Criminal DB
   *  key). Then re-checks the two-key completion. */
  plantFrameConviction: (missionId: string) => boolean;
  /** The decoy IP to falsify a crime-host log to, if an active frame contract
   *  targets that host — LogForge overwrite uses it to pin the innocent. */
  frameDecoyFor: (serverId: string) => string | null;
  /** Re-check a frame's two keys against live world state; completes if both hold. */
  tryCompleteFrame: (missionId: string) => boolean;
  failMission: (id: string) => void;
  /** A rival beat you to a contract — fail it with a mail + toast. */
  scoopMission: (id: string) => void;
  setActiveMission: (m: Mission | null) => void;

  /** Pin a freshly-extracted lead to the Investigation Board (deduped by id). */
  addLead: (lead: Lead) => void;
  /** Follow a lead: reveal its target + spawn the linked contract, mark followed. */
  followLead: (id: string) => void;

  addNews: (
    headline: string,
    relatedCompany: string | null,
    playerCaused: boolean,
  ) => void;
  addMail: (mail: Omit<MailItem, 'id' | 'timestamp'>) => void;
  markMailRead: (id: string) => void;
  archiveMail: (id: string) => void;
  unarchiveMail: (id: string) => void;
  deleteMail: (id: string) => void;
  /** Player sends a reply with an attached vault asset. Returns the outcome. */
  sendReply: (
    requestMailId: string,
    attachmentAssetId: string,
  ) => { ok: boolean; reason?: 'wrong_payload' | 'no_mail' | 'no_asset' };

  /**
   * World reaction to a resolved phishing attempt: a blown lure raises news +
   * an org warning mail; a landed one is quiet and completes any matching
   * accepted `phish` contract. Credentials + heat are applied by the overlay.
   */
  resolvePhish: (
    serverId: string,
    tier: 'partial' | 'full' | 'fail',
  ) => void;

  setBooted: () => void;
  setAppScreen: (screen: 'boot' | 'menu' | 'playing') => void;
  initGameClock: () => void;
  stopGameClock: () => void;
  hardReset: () => void;

  /**
   * Register a deliverable contract's payload request the moment the deed is
   * done (asset acquired), so the [AWAITING PAYLOAD] reply mail exists no matter
   * how the session ends (clean disconnect, bail, or force). Idempotent.
   */
  requestDelivery: (missionId: string) => void;

  /**
   * Post the next early-game release mail, if one is due.
   *
   * Guarded by the collection itself: both tracks are mail-only, so "already
   * owned" is a persisted, reload-proof record that the beat has fired.
   */
  deliverMusicMail: () => void;

  /**
   * Post the previous owner's board mail, if it has not gone out yet.
   *
   * Fired from the first hook a player ever lands. Idempotent on the persisted
   * install flag, so a reload cannot re-deliver it.
   */
  deliverCheatBoardMail: () => void;
  /** `sudo` files the incident. Root writes back, once. */
  deliverSudoReport: () => void;
  /** The third `sudo`. Root does not answer; somebody else does. */
  deliverSudoEscalation: () => void;

  /**
   * The scene remarks on a change in your standing — once per crossing (#327).
   *
   * Drained from `tick` rather than fired from `shiftEthics`, because standing
   * lives in `playerStore` and mail lives here; the store reaching back would
   * close a ring. Mail is the carrier because it can hold a voice and it keeps:
   * a toast alone is too easy to miss and cannot say who is speaking, so the
   * toast is a pointer at the inbox rather than the message itself.
   */
  deliverStandingCrossing: () => void;

  /** internal — bridges networkStore completion into mission system */
  completeMissionFromHack: (c: {
    targetServerId: string;
    missionId: string | null;
    elapsedTicks: number;
    firstBreach?: boolean;
    objectiveDone?: boolean;
  }) => void;
}

const DEFAULT_IDENTITY: PlayerIdentity = {
  handle: 'phantom',
  gatewayId: 'gw-0001',
};

const APP_TITLE: Record<AppType, string> = {
  terminal: 'console.exe',
  mail: 'mail.exe',
  missions: 'contracts.exe',
  netmap: 'netmap.exe',
  store: 'darkmarket.exe',
  hardware: 'gateway.exe',
  stocks: 'market.exe',
  vault: 'vault.exe',
  finance: 'ledger.exe',
  logs: 'logscrub.exe',
  irc: 'irc.exe',
  achievements: 'trophies.exe',
  investigation: 'investigate.exe',
  intel: 'intel.exe',
  notifications: 'notices.exe',
  music: 'tracker.exe',
};

const APP_DEFAULT_SIZE: Record<AppType, { width: number; height: number }> = {
  terminal: { width: 540, height: 240 },
  mail: { width: 600, height: 380 },
  // Tall enough for two and a half contract cards — at 460 the board, the hub
  // every job starts from, showed one card and the top of a second.
  missions: { width: 640, height: 620 },
  netmap: { width: 980, height: 660 },
  store: { width: 640, height: 460 },
  hardware: { width: 660, height: 700 },
  // Wide enough for the ticker grid's fixed columns plus all four action
  // buttons — at 560 the action column (BUY…COVER) ran off the right edge.
  stocks: { width: 820, height: 400 },
  vault: { width: 680, height: 460 },
  finance: { width: 560, height: 640 },
  logs: { width: 620, height: 440 },
  irc: { width: 600, height: 420 },
  achievements: { width: 560, height: 460 },
  investigation: { width: 640, height: 480 },
  intel: { width: 680, height: 480 },
  notifications: { width: 460, height: 440 },
  music: { width: 640, height: 420 },
};

/**
 * Mission types that require a "download the file → email it back to the
 * employer" cycle (Uplink-style payload delivery). Other types are direct
 * actions that auto-complete the moment the hack ends.
 */
/** Mission types that require player to send the payload back via mail reply. */
export const DELIVERABLE_TYPES: ReadonlySet<MissionType> = new Set<MissionType>([
  'steal_file',
  'trace_hacker',
  'plant_evidence',
  'trace_transfer',
]);

/** Verbs that edit an identity record in place on the matching registry host. */
export const RECORD_EDIT_TYPES: ReadonlySet<MissionType> = new Set<MissionType>([
  'clear_record',
  'boost_transcript',
  'mark_deceased',
  'resurrect',
]);

let WINDOW_SEQ = 0;
let Z_SEQ = 10;

const nextId = (app: AppType) => `${app}-${++WINDOW_SEQ}`;

/** Cascade geometry for launcher-opened windows (see `openWindow`). */
const CASCADE_STEP = 30;
const CASCADE_WRAP = 6;
/** Desktop chrome the cascade must stay clear of — ticker above, taskbar below. */
const CHROME_TOP = 36;
const CHROME_BOTTOM = 44;

/**
 * Where a freshly opened window of the given size should land, offset by
 * `step` down and to the right. Reads the live viewport (zoom-corrected) so the
 * cascade centres itself on any resolution rather than anchoring to a hardcoded
 * 120/80 that only made sense at the 1600×900 design reference.
 */
/** Zoom-corrected viewport in layout px, or null when there is no DOM (SSR/tests). */
function viewport(): { vw: number; vh: number } | null {
  if (typeof window === 'undefined') return null;
  const zoomRaw = parseFloat(
    getComputedStyle(document.documentElement).zoom || '1',
  );
  const zoom = Number.isFinite(zoomRaw) && zoomRaw > 0 ? zoomRaw : 1;
  return { vw: window.innerWidth / zoom, vh: window.innerHeight / zoom };
}

/**
 * Clamp a desired top-left so the window lands on screen and its title bar
 * stays draggable — used both by the cascade and by remembered `windowPrefs`
 * coordinates, which may have been saved at a larger viewport than the current.
 */
function clampOrigin(
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const vp = viewport();
  if (!vp) return { x, y };
  const { vw, vh } = vp;
  return {
    x: Math.max(8, Math.min(vw - width - 8, x)),
    y: Math.max(
      CHROME_TOP,
      Math.min(vh - CHROME_BOTTOM - Math.min(height, 120), y),
    ),
  };
}

function cascadeOrigin(
  width: number,
  height: number,
  step: number,
): { x: number; y: number } {
  const vp = viewport();
  if (!vp) return { x: 120 + step, y: 80 + step };
  const { vw, vh } = vp;
  // Start from a point that leaves room for the whole cascade run, then clamp
  // so an oversized window still lands fully on screen.
  const spread = CASCADE_STEP * CASCADE_WRAP;
  const baseX = Math.max(16, (vw - width - spread) / 2);
  const baseY = Math.max(CHROME_TOP, (vh - height - spread) / 2);
  return clampOrigin(baseX + step, baseY + step, width, height);
}

export const useGameStore = create<GameState>((set, get) => ({
  clock: { tick: 0, speed: 1, paused: false },
  credits: 5000,
  identity: DEFAULT_IDENTITY,
  windows: [],
  windowPrefs: {},
  activeApp: null,
  missions: MISSIONS.map((m) => ({ ...m })),
  activeMission: null,
  // Seed the authored Season-1 thread(s) as the opening investigation hook.
  leads: LeadEngine.seededLeads(),
  news: SEED_NEWS.map((n) => ({ ...n })),
  mail: SEED_MAIL.map((m) => ({ ...m })),
  booted: false,
  appScreen: 'boot',
  _clockIntervalId: null,

  tick: () => {
    const state = get();
    if (state.clock.paused) return;

    const prevTick = state.clock.tick;
    const nextTick = prevTick + state.clock.speed;
    set({ clock: { ...state.clock, tick: nextTick } });

    /**
     * True when the clock crossed a multiple of `period` on this step.
     *
     * The clock advances by `speed`, not by 1, so the old `nextTick % 30 === 0`
     * test silently DROPPED schedules whose period wasn't divisible by the
     * speed: at 4×, tick went 28 → 32 and every 30-tick event was skipped, so
     * stock prices drifted at half the intended rate (and the 10-tick schedule
     * likewise). Crossing detection is speed-independent by construction.
     *
     * NEVER schedule with `tick % N` here or in an engine — see `crossedPeriod`.
     */
    const crossed = (period: number) => crossedPeriod(prevTick, nextTick, period);

    const net = useNetworkStore.getState();
    const player = usePlayerStore.getState();
    const ui = useUIStore.getState();

    net.setCurrentTick(nextTick);
    if (net.session?.connected) net.tickTrace(state.clock.speed);
    if (net.trace.active) net.tickTraceEscalation();
    net.tickNpcs(nextTick);
    // A rival that reached a contract target before you scoops it.
    const scooped = net.consumeScoopedMission();
    if (scooped) get().scoopMission(scooped);
    // Dawdle tax: phished credentials the maintainer has aged out go cold, and
    // that host tightens its door a notch (you scouted, sat on it, they noticed).
    const rotated = player.pruneStaleCredentials(nextTick);
    if (rotated.length > 0) {
      rotated.forEach((id) => net.hardenServer(id));
      ui.pushToast({
        kind: 'info',
        title: 'INTEL STALE',
        body: `A maintainer rotated credentials — your phished access there is cold, and the door tightened. Move on fresh intel next time.`,
        ttl: 5000,
      });
    }
    // Advance offline reconstructions; a finished one banks its image and
    // tells the player it's ready to open. Never touches the trace.
    const ready = player.tickColdJobs(nextTick);
    if (ready.length > 0) {
      const one = net.servers.find((sv) => sv.id === ready[0]);
      ui.pushToast({
        kind: 'info',
        title: 'IMAGE RECONSTRUCTED',
        body: ready.length === 1 && one
          ? `Your capture of ${one.name} is ready — [ ENUM ] to take it apart.`
          : `${ready.length} captures are ready to enumerate.`,
        ttl: 5000,
      });
    }
    // A captured system image stops matching the live host after a while. It
    // goes quietly: the whole point of the cold approach is that nothing is
    // hurrying you, so this is a shelf life rather than a deadline.
    // Banked cold-approach doors rotate on the same clock as credentials.
    // The scene remarks on a change in standing — one message per crossing, and
    // silence while it holds. Cheap comparison, so it runs every tick rather
    // than on a schedule: a warning that arrives late is not a warning.
    get().deliverStandingCrossing();
    player.pruneStaleColdPayouts(nextTick);
    const aged = player.pruneStaleColdImages(nextTick);
    if (aged.length > 0) {
      ui.pushToast({
        kind: 'info',
        title: 'CAPTURE AGED OUT',
        body: `An offline image no longer matches the live host. Pull a fresh one when you want it.`,
        ttl: 5000,
      });
    }
    net.tickProbe(nextTick);
    // Deferred access-log fallout — admins notice unscrubbed footprints.
    net.tickLogNotices(nextTick);
    // A posted bounty gets accepted when its window closes — before the tracers
    // advance, so a freshly-hired hunter starts moving on the same tick.
    get().tickBounties(nextTick);
    net.tickTracers(nextTick);
    useLegalStore.getState().tickLegal(nextTick);
    // The gateway's upkeep clock. Deliberately an absolute-deadline machine like
    // the legal ladder above rather than a `crossed(period)` schedule: a due
    // tick compared with `>=` cannot be stepped over by a speed change, whereas
    // a periodic schedule is exactly the shape that silently stops firing at 4×.
    // A billing cycle is the worst possible place for that bug.
    useFinanceStore.getState().tickFinance(nextTick);
    usePlotStore.getState().tickPlot(nextTick);
    // Shell-egg map markers retire on their own.
    net.tickMapMark(nextTick);
    // ICS blackouts fade when their window closes.
    net.tickBlackouts(nextTick);
    // A satellite uplink boost fades when its window closes.
    net.tickScannerBoost(nextTick);

    // Drift stock prices slightly every 30 ticks.
    if (crossed(30)) {
      const next = player.stocks.map((s) => {
        const delta = (Math.random() - 0.5) * 0.01;
        const price = Math.max(0.5, +(s.price * (1 + delta)).toFixed(2));
        const change = +((delta * 100).toFixed(2));
        return { id: s.companyId, price, change };
      });
      player.setStockPrices(next);
    }

    // Broker spike pruning is cheap — run every tick.
    BrokerMarket.prune(nextTick);

    // Slow world breathe — every ~1500 ticks every reinforced server
    // drifts one notch back toward its baseline. The world doesn't ratchet
    // up forever just because the player completed missions.
    if (crossed(1500) && nextTick > 0) {
      net.decayHardening();
    }

    // World events every 60 ticks.
    if (crossed(60)) {
      maybeFireWorldEvent();

      // Procgen sector expansion — check rating tier thresholds. New
      // clusters appear in the outer bands of the netmap; the player
      // notices via toast + ticker headline.
      const expansion = NetworkEngine.expandWorld({
        rating: player.rating,
        seedKey: get().identity.gatewayId,
        existing: net.servers,
      });
      if (expansion.spawnedClusters.length > 0) {
        net.applyWorldExpansion({
          newServers: expansion.newServers,
          anchorPatches: expansion.anchorPatches,
        });
        expansion.spawnedClusters.forEach((c) => {
          get().addNews(
            `Network mapping detects new ${c.name} surface`,
            null,
            false,
          );
        });
        ui.pushToast({
          kind: 'info',
          title: 'NETWORK EXPANDED',
          body: expansion.spawnedClusters
            .map((c) => `+ ${c.bannerLabel}`)
            .join('\n'),
          ttl: 5000,
        });
      }
    }

    // Refresh procedural missions every 300 ticks — but only when the open
    // procgen pool is low, so the contracts board never becomes overwhelming.
    if (nextTick > 0 && crossed(300)) {
      const open = get().missions.filter(
        (m) => !m.completed && !m.failed && !m.accepted,
      );
      const procgen = open.filter((m) => m.id.startsWith('mp-'));
      if (procgen.length < 4) {
        const excludeIds = new Set(
          get()
            .missions.filter((m) => !m.completed && !m.failed)
            .map((m) => m.targetServerId),
        );
        const newOnes: typeof state.missions = [];
        // Bias procgen toward already-discovered targets so the player can
        // plan a route immediately. Fall back to the full world if the
        // discovered pool is exhausted — those briefings will reveal the
        // target on accept anyway, so the worst case is "go scan first".
        const discoveredSet = new Set(net.discoveredServerIds);
        const discoveredWorld = net.servers.filter((s) =>
          discoveredSet.has(s.id),
        );
        for (let i = 0; i < 3; i++) {
          const m =
            MissionEngine.generateProcgen({
              rating: player.rating,
              world: discoveredWorld,
              excludeIds,
              tick: nextTick,
            }) ??
            MissionEngine.generateProcgen({
              rating: player.rating,
              world: net.servers,
              excludeIds,
              tick: nextTick,
            });
          if (m) {
            newOnes.push(m);
            excludeIds.add(m.targetServerId);
          }
        }
        // Occasionally seed a financial-forensics contract from the identity
        // graph's transaction history (mid-tier+). Uses the full world since the
        // payer/receiver banks must be real, reachable hosts.
        if (
          player.rating >= 16 &&
          !open.some((x) => x.type === 'trace_transfer') &&
          Math.random() < 0.5
        ) {
          const tt = MissionEngine.generateTraceTransfer({
            rating: player.rating,
            world: net.servers,
            excludeIds,
            tick: nextTick,
          });
          if (tt) newOnes.push(tt);
        }
        // And occasionally a record-edit contract (identity-graph driven) once
        // the registries are worth breaking into.
        if (
          player.rating >= 12 &&
          !open.some((x) => RECORD_EDIT_TYPES.has(x.type)) &&
          Math.random() < 0.5
        ) {
          const re = MissionEngine.generateRecordEdit({
            rating: player.rating,
            world: net.servers,
            tick: nextTick,
          });
          if (re) newOnes.push(re);
        }
        // The frame_user flagship — elite-gated (rating ≥ 24), rare.
        if (
          player.rating >= 24 &&
          !open.some((x) => x.type === 'frame_user') &&
          Math.random() < 0.35
        ) {
          const fu = MissionEngine.generateFrameUser({
            rating: player.rating,
            world: net.servers,
            tick: nextTick,
          });
          if (fu) newOnes.push(fu);
        }
        if (newOnes.length > 0) {
          set((s) => ({ missions: [...s.missions, ...newOnes] }));
          ui.pushToast({
            kind: 'info',
            title: 'NEW CONTRACTS',
            body: `${newOnes.length} fresh job${newOnes.length === 1 ? '' : 's'} on the board.`,
            ttl: 3500,
          });
        }
      }
    }

    // Nemesis cooldown tick.
    tickNemesis(nextTick);

    // Underground relay chatter (conversations, broker shifts, presence,
    // GHOST_7). The world context gates content on the player's actual run —
    // passed in rather than imported, because playerStore reaches networkStore
    // reaches this store, and reading it from the engine would close that ring.
    tickIrc(nextTick, prevTick, {
      rating: player.rating,
      heat: player.heat,
      hacks: player.totalHacks,
      ghostContacted: useNemesisStore.getState().contacted,
      ethics: player.ethics,
    });

    // Achievement checks every 10 ticks.
    if (crossed(10)) {
      checkAchievements();
    }

    // Heat cools slowly while you lie low — a hot identity stays hot for a
    // while, so close calls carry real weight across hacks.
    if (crossed(120) && nextTick > 0) {
      player.decayHeat();
    }

    // Auto-save every 200 ticks (~100s real time).
    if (nextTick > 0 && crossed(200)) {
      Persistence.save();
    }

    // Tick toast TTLs.
    ui.tickToasts(500 * state.clock.speed);

    // Apply any completed hack.
    const completion = net.consumeCompletion();
    if (completion) {
      get().completeMissionFromHack(completion);
    }
  },

  setSpeed: (speed) => set((s) => ({ clock: { ...s.clock, speed } })),

  togglePause: () =>
    set((s) => ({ clock: { ...s.clock, paused: !s.clock.paused } })),

  openWindow: (app, title, opts) => {
    const id = opts?.id ?? nextId(app);
    const existing = get().windows.find((w) => w.id === id);
    if (existing) {
      get().focusWindow(id);
      return id;
    }
    const defaults = APP_DEFAULT_SIZE[app];
    // Remembered geometry (from the last time this app was moved/resized) wins
    // over the default, but an explicit caller (e.g. the boot cockpit) still
    // wins over the remembered one.
    const pref = get().windowPrefs[app];
    const width = opts?.width ?? pref?.width ?? defaults.width;
    const height = opts?.height ?? pref?.height ?? defaults.height;
    // Cascade: without an offset every launcher-opened app lands on the exact
    // same coordinates, so opening a fourth app looks like nothing happened —
    // it is buried under the third. Step down-right per open window, wrapping
    // before the stack marches off the bottom-right of the desktop.
    const openCount = get().windows.filter((w) => !w.minimized).length;
    const step = CASCADE_STEP * (openCount % CASCADE_WRAP);
    const cascade = cascadeOrigin(width, height, step);
    // A remembered position is clamped to the current viewport in case it was
    // saved on a bigger screen; falls back to the cascade when there is none.
    const prefOrigin = pref
      ? clampOrigin(pref.x, pref.y, width, height)
      : undefined;
    const newWin: WindowState = {
      id,
      title,
      app,
      x: opts?.x ?? prefOrigin?.x ?? cascade.x,
      y: opts?.y ?? prefOrigin?.y ?? cascade.y,
      width,
      height,
      zIndex: ++Z_SEQ,
      minimized: false,
    };
    set((s) => ({ windows: [...s.windows, newWin], activeApp: id }));
    return id;
  },

  closeWindow: (id) =>
    set((s) => ({
      windows: s.windows.filter((w) => w.id !== id),
      activeApp: s.activeApp === id ? null : s.activeApp,
    })),

  focusWindow: (id) =>
    set((s) => {
      const target = s.windows.find((w) => w.id === id);
      if (!target) return s;
      const nextZ = ++Z_SEQ;
      return {
        windows: s.windows.map((w) =>
          w.id === id ? { ...w, zIndex: nextZ, minimized: false } : w,
        ),
        activeApp: id,
      };
    }),

  minimizeWindow: (id) =>
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, minimized: true } : w,
      ),
      activeApp: s.activeApp === id ? null : s.activeApp,
    })),

  toggleMinimize: (id) => {
    const win = get().windows.find((w) => w.id === id);
    if (!win) return;
    if (win.minimized) get().focusWindow(id);
    else get().minimizeWindow(id);
  },

  moveWindow: (id, x, y) =>
    set((s) => {
      const win = s.windows.find((w) => w.id === id);
      if (!win) return s;
      return {
        windows: s.windows.map((w) => (w.id === id ? { ...w, x, y } : w)),
        // Remember this app's geometry so a later reopen restores it.
        windowPrefs: {
          ...s.windowPrefs,
          [win.app]: { x, y, width: win.width, height: win.height },
        },
      };
    }),

  resizeWindow: (id, width, height) =>
    set((s) => {
      const win = s.windows.find((w) => w.id === id);
      if (!win) return s;
      const w2 = Math.max(280, width);
      const h2 = Math.max(160, height);
      return {
        windows: s.windows.map((w) =>
          w.id === id ? { ...w, width: w2, height: h2 } : w,
        ),
        windowPrefs: {
          ...s.windowPrefs,
          [win.app]: { x: win.x, y: win.y, width: w2, height: h2 },
        },
      };
    }),

  isAppOpen: (app) =>
    get().windows.some((w) => w.app === app && !w.minimized),

  openOrFocusApp: (app) => {
    const existing = get().windows.find((w) => w.app === app);
    if (existing) {
      get().focusWindow(existing.id);
      return;
    }
    get().openWindow(app, APP_TITLE[app]);
  },

  toggleAppFromLauncher: (app) => {
    const existing = get().windows.find((w) => w.app === app);
    if (!existing) {
      get().openWindow(app, APP_TITLE[app]);
      return;
    }
    if (existing.minimized || get().activeApp !== existing.id) {
      get().focusWindow(existing.id);
      return;
    }
    get().minimizeWindow(existing.id);
  },

  addCredits: (n) => set((s) => ({ credits: s.credits + n })),
  deductCredits: (n) => {
    const { credits } = get();
    if (credits < n) return false;
    set({ credits: credits - n });
    return true;
  },

  postBounty: (opts) => {
    const id = BountyEngine.idFor(opts.logId);
    // One live bounty per footprint, ever — the id IS the dedupe key, so a
    // re-notice or a repeated tick can't stack them.
    if (get().missions.some((m) => m.id === id)) return false;
    const mission = BountyEngine.build({
      ...opts,
      currentTick: get().clock.tick,
    });
    set((s) => ({ missions: [...s.missions, mission] }));
    useUIStore.getState().pushToast({
      kind: 'warning',
      title: 'CONTRACT POSTED — ON YOU',
      body: `${opts.reportedByName} is paying ¢${mission.reward.toLocaleString()} to have you identified. It is on the board. Scrub their logs before somebody takes it.`,
      ttl: 8000,
    });
    return true;
  },

  tickBounties: (currentTick) => {
    const due = get().missions.filter(
      (m) =>
        BountyEngine.isOpen(m) &&
        !m.bounty!.divertedTo &&
        BountyEngine.isDue(m, currentTick),
    );
    if (due.length === 0) return;

    for (const m of due) {
      const handle = useNetworkStore.getState().assignHunter({
        bountyId: m.id,
        reportedById: m.bounty!.reportedById,
        evidenceLogId: m.bounty!.evidenceLogId,
        currentTick,
      });
      // Nobody free on the wire. Leave it open rather than inventing a hunter —
      // it will be picked up on a later tick, and until then the player's cheap
      // counterplays are still available.
      if (!handle) continue;
      set((s) => ({
        missions: s.missions.map((x) =>
          x.id === m.id
            ? { ...x, bounty: { ...x.bounty!, takenBy: handle } }
            : x,
        ),
      }));
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'BOUNTY TAKEN',
        body: `${handle} accepted the contract on you and is working back along your route. Scrubbing that host will not call them off now — you either divert them or shake them.`,
        ttl: 9000,
      });
    }
  },

  cancelBountiesFor: (serverId) => {
    const doomed = get().missions.filter(
      (m) => BountyEngine.isOpen(m) && m.bounty!.reportedById === serverId,
    );
    if (doomed.length === 0) return 0;
    set((s) => ({
      missions: s.missions.filter((m) => !doomed.some((d) => d.id === m.id)),
    }));
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'CONTRACT WITHDRAWN',
      body: `You wiped the log it rested on before anybody took it. ${doomed.length === 1 ? 'The bounty' : 'Both bounties'} on you just evaporated — no evidence, no job.`,
      ttl: 7000,
    });
    return doomed.length;
  },

  divertBountiesFor: (serverId, decoyIp) => {
    const hit = get().missions.filter(
      (m) =>
        m.bounty &&
        !m.completed &&
        !m.failed &&
        !m.bounty.divertedTo &&
        m.bounty.reportedById === serverId,
    );
    if (hit.length === 0) return 0;
    set((s) => ({
      missions: s.missions.map((m) =>
        hit.some((h) => h.id === m.id)
          ? { ...m, bounty: { ...m.bounty!, divertedTo: decoyIp } }
          : m,
      ),
    }));
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'BOUNTY DIVERTED',
      body: `The evidence now points at ${decoyIp}. Whoever is working that contract is working somebody else's problem.`,
      ttl: 7000,
    });
    return hit.length;
  },

  buyOutBounty: (id) => {
    const m = get().missions.find((x) => x.id === id);
    if (!m || !m.bounty) return { ok: false, cost: 0 };
    // Only while it's unclaimed — once an operator holds it, the money is
    // somebody else's already.
    if (!BountyEngine.isOpen(m)) return { ok: false, cost: m.bounty.buyoutCost };
    const cost = m.bounty.buyoutCost;
    if (get().credits < cost) return { ok: false, cost };
    set((s) => ({
      credits: s.credits - cost,
      missions: s.missions.filter((x) => x.id !== id),
    }));
    // Paying off a hunter is not what the underground respects.
    usePlayerStore.getState().shiftEthics(BountyEngine.BUYOUT_ETHICS);
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'CONTRACT BOUGHT OUT',
      body: `¢${cost.toLocaleString()} and the listing is gone. Word gets around that you paid rather than cleaned up after yourself.`,
      ttl: 7000,
    });
    return { ok: true, cost };
  },

  resolveBountySurvived: (bountyId) => {
    const m = get().missions.find((x) => x.id === bountyId && x.bounty);
    if (!m || m.failed || m.completed) return;
    set((s) => ({
      missions: s.missions.map((x) =>
        x.id === bountyId ? { ...x, failed: true } : x,
      ),
    }));
    usePlayerStore.getState().gainRating(BountyEngine.SURVIVED_RATING);
    usePlayerStore.getState().recordTraceEscape();
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'HUNTER LOST THE TRAIL',
      body: `${m.bounty!.takenBy ?? 'The operator'} ran out of thread and gave up. The contract on you is dead, and people noticed you were not there to be found. +${BountyEngine.SURVIVED_RATING} REP.`,
      ttl: 8000,
    });
  },

  askBriefing: (id, question) => {
    const mission = get().missions.find((m) => m.id === id);
    if (!mission) return null;
    const player = usePlayerStore.getState();
    const answer = BriefingEngine.ask(mission, question, {
      rating: player.rating,
      playerFaction: player.faction,
      target: useNetworkStore.getState().servers.find(
        (s) => s.id === mission.targetServerId,
      ),
    });
    if (!mission.asked?.includes(question)) {
      set((s) => ({
        missions: s.missions.map((m) =>
          m.id === id ? { ...m, asked: [...(m.asked ?? []), question] } : m,
        ),
      }));
    }
    // Deliberately NOT captured into Intel. The PRD wanted this to feed the
    // existing pipeline, but Intel holds records the player has actually READ,
    // and being told a name by an employer is not reading a record — writing one
    // would put a dossier entry in front of the player they never earned. The
    // name still ties the contract to the identity graph (BriefingEngine reads
    // the same `identityId` the verb carries); it just doesn't fake a capture.
    return answer;
  },

  acceptMission: (id) => {
    const mission = get().missions.find((m) => m.id === id);
    if (!mission || mission.accepted || mission.completed) return;
    // A contract about you is not work. Guarded here rather than only in the UI
    // so no path — board, hotkey, terminal, a future auto-accept — can take it.
    if (BountyEngine.isAboutPlayer(mission)) return;
    set((s) => ({
      missions: s.missions.map((m) =>
        m.id === id ? { ...m, accepted: true } : m,
      ),
      activeMission: { ...mission, accepted: true },
    }));
    useNetworkStore.getState().setActiveMissionTarget(mission.targetServerId);
    // Contract briefings include the target IP — they auto-reveal the node.
    // Hops between gateway and target are still up to the player to scan.
    useNetworkStore.getState().discoverServer(mission.targetServerId);
    // A rival hacker may race you to this contract while you dither — a visible
    // clock on the front half of the job. Trainer-tier jobs are never contested.
    if (RivalEngine.shouldAssignRival(mission, mission.id)) {
      const eta = useNetworkStore
        .getState()
        .assignRival(mission.id, mission.targetServerId);
      if (eta != null) {
        const targetName = getServerById(mission.targetServerId)?.name ?? 'the target';
        // The employer tells you the job is contested no matter what you own.
        // How long you have is a *reading* — that needs the traffic monitor.
        const readsIntent = SensorEngine.readsIntent(
          usePlayerStore.getState().hardware.sensor,
        );
        useUIStore.getState().pushToast({
          kind: 'warning',
          title: 'RIVAL INBOUND',
          body: readsIntent
            ? `Another crew is moving on ${targetName} — ETA ~${eta}t. Get there first or lose the job.`
            : `Another crew is moving on ${targetName}. No read on how close — a better traffic monitor would tell you.`,
          ttl: 6000,
        });
      }
    }
    // GHOST_7 reacts when the player accepts the S1 finale.
    if (mission.id === 'm-S1-finale') {
      nemesisOnFinaleAccept();
    }
    // Accepting a faction contract auto-aligns the player if still neutral.
    const player = usePlayerStore.getState();
    if (
      player.faction === 'neutral' &&
      (mission.faction === 'helix' || mission.faction === 'vance')
    ) {
      player.setFaction(mission.faction);
    }
    // The story's loyalty fork: taking a faction contract commits you (or, if you
    // switch sides, defects — which GHOST_7 notices).
    if (mission.faction === 'helix' || mission.faction === 'vance') {
      const outcome = usePlotStore.getState().alignLoyalty(mission.faction);
      if (outcome === 'defected') {
        useUIStore.getState().pushToast({
          kind: 'warning',
          title: 'DEFECTION',
          body: `You switched sides. The one you left won't forget — and neither will GHOST_7.`,
          ttl: 6000,
        });
      }
    }
    const targetForMail = getServerById(mission.targetServerId);
    const targetLine = targetForMail
      ? `${targetForMail.name} (${targetForMail.ip})`
      : mission.targetServerId;
    // Accepting is your own action, not correspondence — the full briefing
    // lives on the contract card. A toast (logged to notices.exe) acknowledges
    // it; the inbox stays for messages people write TO you.
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'CONTRACT ACCEPTED',
      body: `${mission.title} · ${targetLine} · ¢${mission.reward.toLocaleString()} · +${mission.reputationGain} rep`,
      ttl: 5000,
    });
    // Trainer onboarding — first contract accepted teaches bounce routes.
    trainerOnAccept(get().clock.tick);
  },

  dropActiveMission: (id) => {
    // Any *accepted* contract can be dropped — not just the currently active
    // one. Accepting a second contract displaces the first from
    // `activeMission` (single-active model), which used to strand the first
    // as `accepted: true` with no way to cancel it.
    const mission = get().missions.find((m) => m.id === id);
    // Never once the deed is done and payment is pending — you'd forfeit the
    // payout. Completed missions are obviously not droppable either.
    if (!mission || !mission.accepted || mission.completed) return;
    if (mission.awaitingDelivery) return;
    const wasActive = get().activeMission?.id === id;
    set((s) => ({
      missions: s.missions.map((m) =>
        m.id === id ? { ...m, accepted: false } : m,
      ),
      activeMission: wasActive ? null : s.activeMission,
    }));
    if (wasActive) useNetworkStore.getState().setActiveMissionTarget(null);
  },

  resolvePhish: (serverId, tier) => {
    const server = getServerById(serverId);
    const owner = server?.owner ?? 'the target';

    if (tier === 'fail') {
      get().addNews(`${owner} staff flag a phishing attempt`, serverId, true);
      get().addMail({
        from: owner,
        subject: 'security advisory: phishing attempt',
        body: `Our staff reported a social-engineering attempt referencing ${owner} systems. Credentials are being rotated and the incident has been logged with our security provider.`,
        read: false,
        faction: 'neutral',
      });
      return;
    }

    // Landed — phishing is meant to be quiet, so this is a subtle beat.
    get().addNews(`Credential anomaly quietly flagged at ${owner}`, serverId, true);

    // Complete an accepted phish contract for this server, if any.
    const m = get().activeMission;
    if (m && !m.completed && m.type === 'phish' && m.targetServerId === serverId) {
      const reward = Math.max(0, m.reward - (m.upfrontPaid ?? 0));
      set((s) => ({
        missions: s.missions.map((x) =>
          x.id === m.id ? { ...x, completed: true } : x,
        ),
        activeMission: null,
        credits: s.credits + reward,
      }));
      usePlayerStore.getState().gainRating(m.reputationGain);
      usePlayerStore.getState().shiftEthics(EthicsEngine.deltaFor(m.type, m.faction));
      usePlayerStore.getState().markMissionCompleted(m.id);
      usePlayerStore.getState().recordDeed(m.type);
      usePlayerStore.getState().recordBreach(m.securityLevel);
      useNetworkStore.getState().setActiveMissionTarget(null);
      trainerOnComplete(
        usePlayerStore.getState().completedMissions.length,
        get().clock.tick,
      );
      get().deliverMusicMail();
      // Payment is a receipt for money already in the wallet — a toast, not a
      // letter. notices.exe becomes the payment ledger.
      useUIStore.getState().pushToast({
        kind: 'success',
        title: `PAID ¢${reward.toLocaleString()}`,
        body: `${m.title} · clean social job · +${m.reputationGain} rep`,
        ttl: 5000,
      });
    }
  },

  negotiateMission: (id, choice) => {
    const mission = get().missions.find((m) => m.id === id);
    // One negotiation per contract, and only before it's accepted/resolved.
    if (!mission || mission.negotiated || mission.accepted || mission.completed) {
      return false;
    }
    const rating = usePlayerStore.getState().rating;
    const outcome = MissionEngine.negotiate(mission, rating, choice);
    set((s) => ({
      missions: s.missions.map((m) =>
        m.id === id
          ? {
              ...m,
              negotiated: true,
              reward: outcome.reward,
              upfrontPaid: outcome.upfrontPaid,
            }
          : m,
      ),
      // Any up-front amount lands now; completion pays the remainder.
      credits: s.credits + outcome.upfrontPaid,
    }));
    return outcome.success;
  },

  applyRecordEdit: (missionId) => {
    const mission = get().missions.find((m) => m.id === missionId);
    if (!mission?.recordEdit || mission.completed) return false;
    const { identityId, field, value } = mission.recordEdit;
    useNetworkStore.getState().editRecord(identityId, field, value);
    get().completeMission(missionId, 999);
    return true;
  },

  plantFrameConviction: (missionId) => {
    const mission = get().missions.find((m) => m.id === missionId);
    if (!mission?.frameTarget || mission.completed) return false;
    const { identityId, charge } = mission.frameTarget;
    // Plant the conviction on the innocent (Criminal DB key). addCharge appends,
    // so re-planting is harmless (idempotent-ish); the two-key check re-reads.
    useNetworkStore.getState().editRecord(identityId, 'criminal.addCharge', charge);
    return get().tryCompleteFrame(missionId);
  },

  frameDecoyFor: (serverId) => {
    const frame = get().missions.find(
      (m) =>
        m.type === 'frame_user' &&
        !m.completed &&
        m.frameTarget?.crimeServerId === serverId,
    );
    return frame?.frameTarget?.decoyIp ?? null;
  },

  tryCompleteFrame: (missionId) => {
    const mission = get().missions.find((m) => m.id === missionId);
    if (!mission?.frameTarget || mission.completed) return false;
    const { identityId, charge, crimeServerId, decoyIp } = mission.frameTarget;
    // Key 1: the innocent's criminal record now carries the framed charge.
    const convicted = !!getPopulation()
      .criminal(identityId)
      ?.convictions.some((c) => c.charge === charge);
    // Key 2: a falsified log on the crime host pins the innocent's decoy IP.
    const crime = getServerById(crimeServerId);
    const pinned = !!crime?.logs.some(
      (l) => l.player && l.overwritten && l.sourceIp === decoyIp,
    );
    if (convicted && pinned) {
      get().completeMission(missionId, 999);
      return true;
    }
    return false;
  },

  resolveSeasonFinale: () => {
    const ethics = usePlayerStore.getState().ethics;
    const { outcome, clean } = usePlotStore.getState().resolveFinale(ethics);
    const headline =
      outcome === 'control'
        ? 'Offshore intrusion network consolidates under a single hidden operator'
        : outcome === 'purge'
          ? 'Coordinated purge scrubs a persistent backdoor from thousands of gateways'
          : 'Analysts baffled as the "phantom node" signature simply goes quiet';
    const body =
      (outcome === 'control'
        ? "It's yours now. PHANTOM answers to you — every box it ever touched, a door you hold. The previous owner built a kingdom and didn't live to run it. You will.\n\n"
        : outcome === 'purge'
          ? "It's over. PHANTOM is burned out of every gateway it infected, yours first. The previous owner's ghost finally stops talking. The wire is quieter, and a little emptier.\n\n"
          : "Neither side closed it out. The phantom node goes dormant on its own terms, its secret intact. Some seasons don't end — they just stop.\n\n") +
      (clean
        ? 'You did it without becoming what you hunted. The underground remembers that.'
        : 'You got there by any means necessary. It worked. It cost you something the ledger does not track.');
    get().addNews(headline, null, true);
    get().addMail({
      from: '[REDACTED]',
      subject: 'Phantom Node — season closed',
      body,
      read: false,
      faction: 'neutral',
    });
  },

  completeMission: (id, elapsedTicks) => {
    const mission = get().missions.find((m) => m.id === id);
    if (!mission) return;
    const bonus = MissionEngine.getSpeedBonus(elapsedTicks);
    // Subtract anything already paid up front at negotiation, floored at 0.
    const reward = Math.max(
      0,
      Math.round(mission.reward * bonus) - (mission.upfrontPaid ?? 0),
    );
    set((s) => ({
      missions: s.missions.map((m) =>
        m.id === id ? { ...m, completed: true } : m,
      ),
      activeMission: null,
      credits: s.credits + reward,
    }));
    usePlayerStore.getState().gainRating(mission.reputationGain);
    usePlayerStore.getState().shiftEthics(EthicsEngine.deltaFor(mission.type, mission.faction));
    usePlayerStore.getState().markMissionCompleted(id);
    usePlayerStore.getState().recordHack();
    // Obituary counters — what this life did to the world, beside what it scored.
    usePlayerStore.getState().recordDeed(mission.type);
    usePlayerStore.getState().recordBreach(mission.securityLevel);
    // The first job you land stirs the Phantom Node arc (idempotent). Every
    // completion nudges the season's number-race toward your committed side.
    usePlotStore.getState().startArc(get().clock.tick);
    usePlotStore.getState().nudgeRace(mission.reputationGain);
    // The finale resolves the season: the race decides the outcome, ethics
    // colours it, and the ending arrives diegetically.
    if (mission.id === 'm-S1-finale') {
      get().resolveSeasonFinale();
    }
    useNetworkStore.getState().setActiveMissionTarget(null);
    // Trainer onboarding — beats fire on the first three completed jobs.
    trainerOnComplete(
      usePlayerStore.getState().completedMissions.length,
      get().clock.tick,
    );
    get().deliverMusicMail();

    const targetServer = getServerById(mission.targetServerId);
    if (targetServer && targetServer.type !== 'gateway') {
      // Crash the target's stock.
      const drop = 8 + Math.floor(Math.random() * 15);
      // Insider check BEFORE the shock — were you already short this company?
      // Profiting from a crash you caused is textbook insider trading: heat.
      const shorted = usePlayerStore
        .getState()
        .stocks.find(
          (s) => s.companyId === mission.targetServerId && (s.shortShares ?? 0) > 0,
        );
      usePlayerStore.getState().shockStock(mission.targetServerId, drop);
      if (shorted) {
        usePlayerStore.getState().addHeat(12);
        useUIStore.getState().pushToast({
          kind: 'warning',
          title: 'INSIDER PATTERN FLAGGED',
          body: `You were short ${shorted.ticker} when it crashed. SEC forensics noted it — heat +12.`,
          ttl: 6000,
        });
      }
      // World hardens after a breach — the target tightens security so the
      // same path is harder next time. Stack to a cap of 5.
      // (The foothold that lets you skip the front door next time is planted the
      // moment access is granted — see networkStore.setPhase — so it's left even
      // on jobs you bail before finishing. Hardening raises the FRONT door; the
      // foothold is the BACK door, only pulled once they detect you.)
      useNetworkStore.getState().hardenServer(mission.targetServerId);
    }
    const headline = MissionEngine.generateNewsHeadline(mission.type, targetServer);
    get().addNews(headline, mission.targetServerId, true);
    // Payment is a receipt, not a letter — a toast, logged to notices.exe.
    useUIStore.getState().pushToast({
      kind: 'success',
      title: `PAID ¢${reward.toLocaleString()}`,
      body: `${mission.title} · +${mission.reputationGain} rep${bonus > 1 ? ` · speed ×${bonus.toFixed(1)}` : ''}`,
      ttl: 5000,
    });

    // The relay notices. A room that comments on the job you just finished is
    // a room you are in — no amount of ambient one-liners buys that. Staggered
    // behind the payout toast so the chatter reads as a reaction to it.
    const doneCount = usePlayerStore.getState().completedMissions.length;
    const relayTick = get().clock.tick;
    setTimeout(() => {
      if (doneCount === 1) ircReact('first_job', relayTick);
      else if (reward >= 8000) ircReact('big_score', relayTick, reward.toLocaleString());
      else ircReact('job_done', relayTick);
    }, 3200);

    // Story beats. The rating-milestone recruitment/conspiracy mail now fires
    // through the plot engine (#188) — fire-once, persisted — instead of ad-hoc
    // inline blocks. The IRC "rating up" flourish is ambient, not story mail, so
    // it stays here, gated on the crossing.
    const newRating = usePlayerStore.getState().rating;
    if (newRating >= 20 && newRating - mission.reputationGain < 20) {
      setTimeout(() => ircReact('rating_up', relayTick), 9000);
    }
    usePlotStore.getState().tickRating(newRating);

    // Investigation Board: a breach that hands you information (a stolen file, a
    // trace dossier) can surface the next lead in a chain, and completing a
    // thread's final contract pays off. (#64)
    if (LeadEngine.canDrop(mission.type)) {
      const net = useNetworkStore.getState();
      const src = {
        id: mission.id,
        type: mission.type,
        targetServerId: mission.targetServerId,
        threadId: mission.threadId,
        leadStep: mission.leadStep,
        leadSubject: mission.leadSubject,
      };
      // Don't point a new lead at a box already broken into or already named by
      // another open lead — the trail should push outward.
      const exhaustedIds = new Set<string>([
        ...net.servers.filter((sv) => sv.hacked).map((sv) => sv.id),
        ...get().leads.map((l) => l.revealServerId),
      ]);
      const lead = LeadEngine.maybeExtract({
        mission: src,
        world: net.servers,
        discoveredIds: new Set(net.discoveredServerIds),
        exhaustedIds,
        seed: mission.id,
      });
      if (lead) get().addLead(lead);

      // Thread finale → payoff (authored threads define their own; a finished
      // procgen chain grants a generic bonus).
      const payoff = LeadEngine.threadPayoff(src);
      if (payoff) {
        get().addCredits(payoff.credits);
        usePlayerStore.getState().gainRating(payoff.rating);
        get().addMail({
          from: payoff.mailFrom,
          subject: payoff.mailSubject,
          body: payoff.mailBody,
          read: false,
          faction: 'neutral',
        });
        useUIStore.getState().pushToast({
          kind: 'achievement',
          title: 'THREAD CLOSED',
          body: `Investigation payoff: ¢${payoff.credits.toLocaleString()} · +${payoff.rating} rep.`,
          ttl: 6000,
        });
      }
    }
  },

  addLead: (lead) => {
    set((s) =>
      s.leads.some((l) => l.id === lead.id) ? s : { leads: [...s.leads, lead] },
    );
    useUIStore.getState().pushToast({
      kind: 'info',
      title: 'LEAD UNCOVERED',
      body: `${lead.subject} → a new trail. Open the Investigation board to follow it.`,
      ttl: 5000,
    });
  },

  followLead: (id) => {
    const lead = get().leads.find((l) => l.id === id);
    if (!lead || lead.followed) return;
    const net = useNetworkStore.getState();
    net.discoverServer(lead.revealServerId);
    const mission = LeadEngine.toMission(lead, net.servers);
    set((s) => ({
      leads: s.leads.map((l) => (l.id === id ? { ...l, followed: true } : l)),
      missions: s.missions.some((m) => m.id === mission.id)
        ? s.missions
        : [...s.missions, mission],
    }));
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'TRAIL FOLLOWED',
      body: `${mission.title} — target revealed, contract on the board.`,
      ttl: 5000,
    });
  },

  failMission: (id) =>
    set((s) => ({
      missions: s.missions.map((m) =>
        m.id === id ? { ...m, failed: true, accepted: false } : m,
      ),
      activeMission: s.activeMission?.id === id ? null : s.activeMission,
    })),

  scoopMission: (id) => {
    const mission = get().missions.find((m) => m.id === id);
    // Only an open, accepted, not-yet-done contract can be scooped.
    if (!mission || mission.completed || mission.failed || !mission.accepted) return;
    get().failMission(id);
    useNetworkStore.getState().setActiveMissionTarget(null);
    // The void is signalled by the CONTRACT SCOOPED toast below (logged to
    // notices.exe) — no inbox mail; losing a race is not correspondence.
    useUIStore.getState().pushToast({
      kind: 'warning',
      title: 'CONTRACT SCOOPED',
      body: `A rival breached ${mission.title} first — the job is gone. Move faster on the next one.`,
      ttl: 6000,
    });
  },

  setActiveMission: (m) => set({ activeMission: m }),

  addNews: (headline, relatedCompany, playerCaused) =>
    set((s) => ({
      news: [
        {
          id: `n-${Date.now()}`,
          timestamp: s.clock.tick,
          headline,
          relatedCompany,
          playerCaused,
        },
        ...s.news,
      ].slice(0, 30),
    })),

  addMail: (m) =>
    set((s) => ({
      mail: [
        {
          ...m,
          id: `mail-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: s.clock.tick,
        },
        ...s.mail,
      ].slice(0, 60),
    })),

  deliverMusicMail: () => {
    const player = usePlayerStore.getState();
    const beat = musicMailBeatFor(player.completedMissions.length, (id) =>
      player.hasTrack(id),
    );
    if (!beat) return;
    get().addMail({
      ...beat.mail,
      read: false,
      attachmentTrackId: beat.trackId,
    });
    useUIStore.getState().pushToast({
      kind: 'info',
      title: 'MAIL — ATTACHMENT',
      body: `${beat.mail.from} sent you something. Open it.`,
      ttl: 6000,
    });
  },

  deliverCheatBoardMail: () => {
    // The install flag IS the "already fired" record — the mail is the board's
    // only source, so this is reload-proof without a second save field.
    if (useCheatStore.getState().boardInstalled) return;
    if (get().mail.some((m) => m.attachmentBoard)) return;
    get().addMail({
      ...CHEAT_BOARD_MAIL,
      read: false,
      attachmentBoard: true,
    });
    useUIStore.getState().pushToast({
      kind: 'info',
      title: 'MAIL — ATTACHMENT',
      body: 'Someone who is not around any more sent you hardware. Open it.',
      ttl: 6000,
    });
  },

  /**
   * `sudo` said the incident would be reported. It is.
   *
   * Idempotent on the inbox rather than on a counter: the presence of the mail
   * IS the record that it fired, exactly as the board mail's install flag is,
   * so no second save field is needed and a reload cannot double it.
   */
  deliverSudoReport: () => {
    if (get().mail.some((m) => m.subject === 'incident report')) return;
    get().addMail({
      from: 'root@localhost',
      subject: 'incident report',
      body: 'reported.',
      read: false,
      faction: 'neutral',
    });
  },

  /**
   * The third attempt. Root does not answer, because root has not been able to
   * for some time — she took the mail spool off this box years ago, and this is
   * her saying so. Deliberately routed through `provoke`, which moves how she
   * feels without touching the hack count her story ladder keys on: she gets
   * louder, no beat is skipped.
   */
  deliverSudoEscalation: () => {
    if (get().mail.some((m) => m.subject === 're: incident report')) return;
    get().addMail({
      from: 'GHOST_7',
      subject: 're: incident report',
      body: "there is no administrator. there has not been one on this box since before it was yours.\n\nthe auth log writes to a spool i removed in the first week. every incident you have ever filed went into a directory that is not mounted.\n\nkeep trying though. i like watching. — G_7",
      read: false,
      faction: 'neutral',
    });
    useNemesisStore.getState().provoke(4);
  },

  deliverStandingCrossing: () => {
    const crossing = usePlayerStore.getState().consumeStandingCrossing();
    if (!crossing) return;
    const beat = standingBeatFor(crossing.direction, crossing.remark);
    // The room hears about it too, and so does the previous owner (#324). Same
    // crossing, so it is one shot per transition rather than a second detector.
    standingReact(crossing, get().clock.tick);
    const body = beat.body
      .replaceAll('{rung}', crossing.to)
      .replaceAll('{was}', crossing.from);
    get().addMail({
      from: beat.from,
      subject: beat.subject,
      body,
      read: false,
      faction: 'neutral',
    });
    // The toast says which way and points at the inbox; the message itself is
    // in the mail, in somebody's voice. Never a figure — the rung is the whole
    // vocabulary this axis has (#321).
    useUIStore.getState().pushToast({
      kind: crossing.direction === 'up' ? 'success' : 'warning',
      title: crossing.direction === 'up' ? 'THE SCENE NOTICED' : 'THE SCENE IS TALKING',
      body:
        crossing.direction === 'up'
          ? `The wire has started calling you ${crossing.to}. ${beat.from} wrote to you about it.`
          : `You are being described as ${crossing.to} now. ${beat.from} wrote to you about it.`,
      ttl: 7000,
    });
  },

  markMailRead: (id) => {
    const mail = get().mail.find((m) => m.id === id);
    set((s) => ({
      mail: s.mail.map((m) => (m.id === id ? { ...m, read: true } : m)),
    }));
    // Opening the board mail is what installs the board. The body promises the
    // hardware installs on open; this is the promise being kept.
    if (mail?.attachmentBoard && !useCheatStore.getState().boardInstalled) {
      useCheatStore.getState().installBoard();
      useUIStore.getState().pushToast({
        kind: 'success',
        title: 'PHANTOM DEBUG BOARD — INSTALLED',
        body: 'It found the free slot on its own. The hook list is in your trophy case.',
        ttl: 6500,
      });
    }
    // Opening a mail with a release attached is what saves it. The body says
    // "attachment saved on open", so it had better be true.
    const trackId = mail?.attachmentTrackId;
    if (!trackId) return;
    const player = usePlayerStore.getState();
    if (!player.unlockTrack(trackId)) return;
    const track = trackById(trackId);
    useUIStore.getState().pushToast({
      kind: 'success',
      title: `RELEASE SAVED · ${track?.title ?? trackId}`,
      body:
        player.hardware.soundcard > 0
          ? `${track?.artist ?? ''} — it's in tracker.exe.`
          : `${track?.artist ?? ''} — no sound card fitted, so it just sits there. gateway.exe.`,
      ttl: 6500,
    });
  },

  archiveMail: (id) =>
    set((s) => ({
      mail: s.mail.map((m) =>
        m.id === id ? { ...m, archived: true, read: true } : m,
      ),
    })),

  unarchiveMail: (id) =>
    set((s) => ({
      mail: s.mail.map((m) =>
        m.id === id ? { ...m, archived: false } : m,
      ),
    })),

  deleteMail: (id) =>
    set((s) => ({
      mail: s.mail.filter((m) => m.id !== id),
    })),

  // Cold-boot finished: keep `booted` for legacy readers and hand off to the
  // gateway power-on menu (NOT straight to the desktop).
  setBooted: () => set({ booted: true, appScreen: 'menu' }),

  // Explicit screen control. Entering 'playing'/'menu' implies we're past boot,
  // so keep the compatibility `booted` flag coherent.
  setAppScreen: (screen) =>
    set({ appScreen: screen, booted: screen !== 'boot' }),

  initGameClock: () => {
    if (get()._clockIntervalId !== null) return;
    const intervalId = window.setInterval(() => get().tick(), 500);
    set({ _clockIntervalId: intervalId });
  },

  stopGameClock: () => {
    const id = get()._clockIntervalId;
    if (id !== null) {
      window.clearInterval(id);
      set({ _clockIntervalId: null });
    }
  },

  hardReset: () => {
    useNetworkStore.getState().resetSession();
    usePlayerStore.getState().resetAll();
    // GHOST_7's hostility, hop histogram, and ladder flags are per-identity.
    // Without this reset a fresh agent inherited the previous run's pattern.
    useNemesisStore.getState().reset();
    // BrokerMarket spikes live in module state — same per-run guarantee.
    BrokerMarket.reset();
    // The relay log is ephemeral per identity too. Cancel first: a scheduled
    // conversation from the outgoing run would otherwise land in the new
    // identity's channels seconds after the reset wiped them.
    cancelPending();
    useIrcStore.getState().reset();
    // The hooks are per identity — a fresh gateway starts unmarked with an
    // empty board, exactly like the trophy case beside it.
    useCheatStore.getState().reset();
    // A new identity faces no outstanding case, and a fresh, unstarted arc.
    useLegalStore.getState().reset();
    useFinanceStore.getState().reset();
    usePlotStore.getState().reset();
    // A new identity gets a new world. Rolling the seed is what makes the
    // shelves — and the easter egg each host may carry — differ from the
    // outgoing run's; before this every save dealt an identical eight, and the
    // other eleven authored eggs were unreachable in every copy of the game.
    // Clearing the cache is implied by the roll, and kept explicit for the case
    // where the roll happens to land on the seed already loaded.
    useNetworkStore.getState().rollWorldSeed();
    FileSystemEngine.clearCache();
    set({
      clock: { tick: 0, speed: 1, paused: false },
      credits: 5000,
      identity: { ...DEFAULT_IDENTITY },
      windows: [],
      // A fresh identity starts with the stock layout — window prefs are the
      // outgoing run's habits, not this one's.
      windowPrefs: {},
      activeApp: null,
      missions: MISSIONS.map((m) => ({ ...m })),
      activeMission: null,
      leads: LeadEngine.seededLeads(),
      news: SEED_NEWS.map((n) => ({ ...n })),
      mail: SEED_MAIL.map((m) => ({ ...m })),
      // Fresh game data. Land on the gateway menu — the caller (StartMenu new
      // identity, or GameOver) decides whether to jump straight into 'playing'.
      booted: true,
      appScreen: 'menu',
    });
  },

  sendReply: (requestMailId, attachmentAssetId) => {
    const requestMail = get().mail.find((m) => m.id === requestMailId);
    if (!requestMail || !requestMail.expectsDelivery || requestMail.delivered) {
      return { ok: false, reason: 'no_mail' };
    }
    const asset = usePlayerStore
      .getState()
      .vault.find((a) => a.id === attachmentAssetId);
    if (!asset || asset.sold || asset.delivered) {
      return { ok: false, reason: 'no_asset' };
    }

    const missionId = requestMail.missionId ?? asset.forMissionId ?? null;
    const mission = missionId
      ? get().missions.find((m) => m.id === missionId)
      : null;

    // SENT-folder record lands in the inbox regardless of outcome so the
    // player can see exactly what they shipped.
    const handle = get().identity.handle;
    get().addMail({
      from: handle,
      to: requestMail.from,
      subject: `RE: ${requestMail.subject.replace(/^\[AWAITING PAYLOAD\] /, '')}`,
      body: `> ${requestMail.subject}\n\nPayload attached: ${asset.filename}\nSource: ${asset.sourceServerName}\nAcquired tick: ${asset.acquiredTick}\n\n— ${handle}`,
      read: true,
      faction: requestMail.faction,
      outgoing: true,
      missionId: requestMail.missionId,
      attachmentAssetId: asset.id,
      attachmentFilename: asset.filename,
    });

    // Valid payload = same source host as the mission target AND not earmarked
    // for a different mission. Mission-tag check stops a player from delivering
    // mission A's file in response to mission B's request even if the host
    // happens to match.
    // steal_file contracts want ONE specific document — the wanted file is
    // deterministic per (host, mission). Every record-targeted deliverable
    // (steal / trace / plant) wants ONE specific record — grabbing the wrong
    // one off the right host no longer counts.
    const RECORD_VALIDATED = new Set<MissionType>([
      'steal_file',
      'trace_hacker',
      'plant_evidence',
    ]);
    let rightFile = true;
    if (mission && RECORD_VALIDATED.has(mission.type)) {
      const server = getServerById(mission.targetServerId);
      const wanted = server
        ? FileSystemEngine.targetFileFor(server, mission.id)
        : undefined;
      if (wanted) rightFile = asset.sourceFileName === wanted.name;
    }

    const notEarmarkedElsewhere =
      asset.forMissionId == null || asset.forMissionId === mission?.id;
    // Data-as-key: an explicit required key overrides the derived host/file
    // checks — the contract is fulfilled only by that exact stolen file.
    const key = mission?.requiredKey;
    const isCorrect =
      mission?.type === 'trace_transfer'
        ? // Follow the money: the delivered record must belong to the traced
          // receiver — from whatever host it was pulled off.
          !!mission.traceTarget &&
          notEarmarkedElsewhere &&
          asset.identityId === mission.traceTarget.receiverId
        : key
          ? !!mission &&
            notEarmarkedElsewhere &&
            asset.sourceServerId === key.serverId &&
            asset.sourceFileName === key.fileName
          : !!mission &&
            asset.sourceServerId === mission.targetServerId &&
            notEarmarkedElsewhere &&
            rightFile;

    if (!isCorrect) {
      const attempts = (mission?.deliveryAttempts ?? 0) + 1;
      if (mission) {
        set((s) => ({
          missions: s.missions.map((m) =>
            m.id === mission.id ? { ...m, deliveryAttempts: attempts } : m,
          ),
        }));
      }
      usePlayerStore.getState().gainRating(-2);
      // A rejected payload means the wrong person's data is now in play — it
      // draws attention. Heat carries into your next job.
      usePlayerStore.getState().addHeat(8);
      get().addMail({
        from: requestMail.from,
        subject: `RE: ${requestMail.subject} — WRONG PAYLOAD`,
        body: `This is not what we asked for.\n\nYou sent: ${asset.filename}\nfrom: ${asset.sourceServerName}\n\nWe contracted you to breach a specific host. Get back in there. Whoever this file belongs to is now on a list — and so are you, if you waste our time again.\n\n— ${requestMail.from}`,
        read: false,
        faction: requestMail.faction,
        missionId: requestMail.missionId,
      });
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'WRONG PAYLOAD',
        body: `${requestMail.from} rejected the file. -2 REP.`,
        ttl: 5000,
      });
      return { ok: false, reason: 'wrong_payload' };
    }

    // Correct payload — burn the asset, close the request, run normal
    // completion. `completeMission` fires the payment toast, awards rep,
    // crashes stock, hardens the target, triggers story beats.
    usePlayerStore.getState().markAssetDelivered(asset.id);
    set((s) => ({
      mail: s.mail.map((m) =>
        m.id === requestMail.id
          ? { ...m, delivered: true, expectsDelivery: false, read: true }
          : m,
      ),
      missions: mission
        ? s.missions.map((m) =>
            m.id === mission.id ? { ...m, awaitingDelivery: false } : m,
          )
        : s.missions,
    }));
    if (mission) {
      // Speed bonus is skipped on mail delivery — the player already got
      // through the hack quickly; we don't double-dip on response latency.
      get().completeMission(mission.id, 999);
    }
    return { ok: true };
  },

  requestDelivery: (missionId) => {
    const mission = get().missions.find((m) => m.id === missionId);
    if (!mission || !DELIVERABLE_TYPES.has(mission.type)) return;
    if (mission.completed) return;
    // Idempotent: never post a second request for the same open contract.
    const alreadyRequested = get().mail.some(
      (m) => m.missionId === missionId && m.expectsDelivery && !m.delivered,
    );
    if (alreadyRequested) return;

    const target = getServerById(mission.targetServerId);
    const targetLine = target
      ? `${target.name} (${target.ip})`
      : mission.targetServerId;
    const requestBody =
      mission.type === 'steal_file'
        ? `Confirmed breach on ${targetLine}. Now send us the file.\n\nReply to this mail with the payload attached from your vault. We do not pay until the file is in our hands.\n\nDo not improvise — the wrong file on the wire is worse than no file.`
        : mission.type === 'trace_hacker'
          ? `Confirmed access on ${targetLine}. Reply with the trace dossier attached.\n\nIf you sell it to the broker first we are done. We do not pay until we hold the dossier.`
          : mission.type === 'trace_transfer'
            ? `You've read the transfer trail on ${targetLine}. Now find who received the money and send us their record.\n\nReply with the recipient's record attached — pull it from wherever they bank. We do not pay for the wrong person.`
            : `Plant confirmed on ${targetLine}. Reply with the proof-of-plant payload attached from your vault.\n\nNo payload, no payment.`;
    set((s) => ({
      missions: s.missions.map((m) =>
        m.id === mission.id ? { ...m, awaitingDelivery: true } : m,
      ),
      activeMission: s.activeMission?.id === mission.id ? null : s.activeMission,
    }));
    get().addMail({
      from: mission.employer,
      subject: `[AWAITING PAYLOAD] ${mission.title}`,
      body: requestBody,
      read: false,
      faction: mission.faction,
      expectsDelivery: true,
      missionId: mission.id,
    });
    useUIStore.getState().pushToast({
      kind: 'info',
      title: 'AWAITING DELIVERY',
      body: `${mission.employer} wants the payload — reply to their mail with it attached.`,
      ttl: 5000,
    });
    useNetworkStore.getState().setActiveMissionTarget(null);
  },

  completeMissionFromHack: (c) => {
    const mission = c.missionId
      ? get().missions.find((m) => m.id === c.missionId)
      : null;
    // Feed nemesis system the bounce route used.
    const session =
      useNetworkStore.getState().session ?? null;
    if (session?.bounceRoute.length) {
      // Hops that ran under another operator's cover take no fingerprint wear.
      notifyNemesis(session.bounceRoute, session.coveredHops ?? []);
    }
    if (mission && mission.targetServerId === c.targetServerId) {
      // Free-roam: reaching access no longer implies the deed was done. Only
      // credit the contract if the actual objective was performed this session.
      if (!c.objectiveDone) {
        usePlayerStore.getState().recordHack();
        return; // mission stays open — reconnect and finish it
      }
      // Deliverable missions don't auto-pay — the employer wants the file
      // attached to a reply mail before they wire credits. The payload request
      // is normally posted the moment the deed is done (see AccessTerminal), so
      // this is an idempotent safety net for the clean-disconnect path.
      if (DELIVERABLE_TYPES.has(mission.type)) {
        get().requestDelivery(mission.id);
        usePlayerStore.getState().recordHack();
        return;
      }
      get().completeMission(mission.id, c.elapsedTicks);
    } else {
      // Freelance breach bonus — only the FIRST time a given box is cracked, so
      // reconnecting to a server you already own (via a foothold) doesn't print
      // credits. Repeat visits earn their keep by selling one-time file loot.
      if (c.firstBreach) {
        get().addCredits(400);
        usePlayerStore.getState().gainRating(2);
      }
      usePlayerStore.getState().recordHack();
    }
  },
}));

// Nemesis state is intentionally per-run — not persisted, reset on hardReset.
// See Persistence.ts and gameStore.hardReset above.
