import { create } from 'zustand';
import type {
  LoadoutEntry,
  MasteryCategory,
  MasteryState,
  PlayerHardware,
  Software,
} from '../types/player';
import { EthicsEngine, type RungCrossing } from '../engine/EthicsEngine';
import { VendorEngine, type VendorOffer } from '../engine/VendorEngine';
import { LoadoutEngine } from '../engine/LoadoutEngine';
import { setPlayerRapSheet, FileSystemEngine } from '../engine/FileSystemEngine';
import type { Faction, MissionType, StockTicker } from '../types/game';
import type { StolenAsset } from '../types/loot';
import type { Credential, PhishPretext } from '../types/phishing';
import type { ColdImage, ColdJob, ColdPayout, PayoutKind } from '../types/cold';
import type { CapturedRecord, CapturedFact } from '../types/intel';
import type { RecordKind } from '../types/identity';
import { ColdEngine, IMAGE_PULL_HEAT, NOISE_BURN_HEAT, COLD_JOB_CAP } from '../engine/ColdEngine';
import { SOFTWARE_CATALOG, STARTER_SOFTWARE_IDS, getSoftwareById } from '../data/software';
import {
  STOCK_TICKERS,
  STOCK_PORTFOLIO_CAP,
  SHORT_EXPOSURE_CAP,
  shortPnl,
} from '../data/stocks';
import { MasteryEngine } from '../engine/MasteryEngine';
import { RequirementsEngine } from '../engine/RequirementsEngine';
import { TraceReadout, type TraceFidelity } from '../engine/TraceReadout';
import { ObituaryEngine } from '../engine/ObituaryEngine';
import { PhishingEngine, CREDENTIAL_ROTATE_TICKS } from '../engine/PhishingEngine';

/**
 * Federation-token window — how long a forged SSO token stays warm on the
 * tenants it opened. Deliberately shorter than a phished credential's rotation:
 * a stolen federation token is the most perishable key in the game, so the
 * supply-chain window is a "use it now" opportunity, not a standing skeleton key.
 */
const FEDERATION_TOKEN_TICKS = 250;
import { useUIStore } from './uiStore';
import { useNetworkStore } from './networkStore';

/** How many price points a ticker's sparkline trail keeps. */
export const PRICE_HISTORY_MAX = 40;

/**
 * Append the price we are moving away from, then the new one, trimming to the
 * cap. Seeding with `prev` on the first write means a freshly loaded save
 * draws a line immediately instead of showing an empty box for 30 ticks.
 */
function pushHistory(
  history: number[] | undefined,
  prev: number,
  next: number,
): number[] {
  const base = history?.length ? history : [prev];
  const out = [...base, next];
  return out.length > PRICE_HISTORY_MAX
    ? out.slice(out.length - PRICE_HISTORY_MAX)
    : out;
}

interface PlayerState {
  hardware: PlayerHardware;
  software: Software[];
  rating: number;
  faction: Faction;
  completedMissions: string[];
  stocks: StockTicker[];
  vault: StolenAsset[];
  totalHacks: number;
  totalTraceEscapes: number;
  mastery: MasteryState;
  /**
   * Law-enforcement attention, 0..100. Persists across hacks within an
   * identity (a full seizure/reroll clears it). Rises on close calls (forced
   * disconnects, rejected payloads), decays slowly, and adds a base-trace
   * penalty on future hacks (see TraceEngine.heatMultiplier).
   */
  heat: number;
  /**
   * Hidden ethics axis (Uplink's Neuromancer rating), 0-centred. Moved per
   * completed verb by EthicsEngine — positive = anti-corporate / underground
   * cred, negative = harming individuals. Never gates content; biases faction
   * standing and colours the Episodic Story finale (#158). Persisted per
   * identity.
   */
  ethics: number;
  /**
   * The rung the scene has already remarked on (#327).
   *
   * Persisted, which is what makes the telegraph reload-proof BY CONSTRUCTION
   * rather than by a guard somebody has to remember: a crossing is "the live
   * standing has left the rung we last spoke about", so a reload inside the
   * same rung has nothing to say and cannot re-fire a message already sent.
   */
  announcedRung: number;
  /**
   * How many times the scene has spoken up about your standing. Rotates the
   * voice, so bouncing back and forth over one boundary never replays the same
   * words — a channel that repeats itself is a channel players learn to skip.
   */
  standingRemarks: number;
  /**
   * Credentials obtained by phishing a server's staff. Each pre-solves part (or
   * all) of that server's auth phase and is consumed on use. Persisted.
   */
  credentials: Credential[];
  /** The tool kit the player has chosen for the next hack (picker selection);
   *  consumed + cleared by startHack. Null → startHack uses a default kit. */
  pendingLoadout: LoadoutEntry[] | null;
  /**
   * Software ids air-dropped by an anonymous patron (the `darknet_drop` world
   * event) that are waiting to be claimed for free in the Darknet Market's
   * GIFTED section. Kept separate from `software` so the player has to go pick
   * the gift up — the drop is a reason to open the store, not an auto-grant.
   * Persisted.
   */
  giftedSoftwareIds: string[];
  /**
   * `${serverId}:${fileName}` keys of files already exfiltrated from a host.
   * Re-grabbing a listed file yields a worthless "flooded" asset — the broker
   * already has that leak. Persisted so the one-time-payday rule survives saves.
   */
  exfiltratedFiles: string[];
  /**
   * Track ids the player has collected — mailed to them early on, or found as
   * rare `.mod` files on breached hosts. Persisted. Not loot: a track has no
   * sale value and never enters the Vault, so this is the only place it lives.
   */
  unlockedTrackIds: string[];

  /**
   * Uplink's three obituary counters (`score_peoplefucked` /
   * `score_systemsfucked` / `score_highsecurityhacks`). What this life actually
   * did to the world, as opposed to how well it scored — they are what make two
   * runs at the same rating read as different lives. Persisted with the run and
   * cleared for a new identity. See `engine/ObituaryEngine`.
   */
  peopleBurned: number;
  systemsDestroyed: number;
  highSecBreaches: number;
  /** Credit a completed verb against the obituary counters (verb-driven). */
  recordDeed: (type: MissionType) => void;
  /** Credit a breach of a hard target (security ≥ HIGH_SECURITY_AT). */
  recordBreach: (securityLevel: number) => void;

  hasSoftware: (category: Software['category']) => Software | undefined;
  /**
   * Owned tools of a category the CURRENT gateway can actually run, best
   * version first. A tool whose hardware demands exceed the gateway is
   * installed-but-unrunnable and is excluded here, so a hack never picks it.
   */
  usableSoftware: (category: Software['category']) => Software[];
  /**
   * How much of the trace this gateway can READ, 0..2 — derived from the best
   * runnable Trace-Tracker owned. Deliberately NOT loadout-gated: an instrument
   * bolted to the HUD shouldn't compete with a cracker for a combat slot. The
   * single source for the desktop HUD, the hack overlay and the mobile status
   * bar, so the three can't drift apart. See `engine/TraceReadout`.
   */
  traceFidelity: () => TraceFidelity;
  gainMastery: (
    category: MasteryCategory,
    targetSecurity: number,
    perfect: boolean,
  ) => void;
  upgradeHardware: (
    slot: 'cpuSlots' | 'cpuLevel' | 'ramGb' | 'modemSpeed' | 'encryption' | 'scanner' | 'sensor' | 'gpu' | 'soundcard' | 'motion',
  ) => { ok: boolean; cost: number };
  hardwareUpgradeCost: (
    slot: 'cpuSlots' | 'cpuLevel' | 'ramGb' | 'modemSpeed' | 'encryption' | 'scanner' | 'sensor' | 'gpu' | 'soundcard' | 'motion',
  ) => number;
  /**
   * Install a tool from the darknet market.
   *
   * The single enforcement point for the standing gate (#323) — every purchase
   * surface (shop, terminal, mobile) routes through here, so none of them can
   * disagree about who may buy what, the same reasoning that put the ethics
   * clamp at the single mutation site. `cost` is the VENDOR's price (what the
   * standing does to the list price), which is what the caller must deduct.
   *
   * `bypassStanding` is for grants the fence has no say over — a debug hook is
   * the previous owner's door, not their goodwill.
   */
  buySoftware: (
    id: string,
    opts?: { bypassStanding?: boolean },
  ) => { ok: boolean; cost: number; refusal?: string };
  /** What the market will do about this tool right now. Read-only. */
  vendorOffer: (id: string) => VendorOffer | null;
  /** Queue a free software gift for the player to claim (skips owned/dupes). */
  grantGift: (id: string) => boolean;
  /** Claim a queued gift into the owned toolset. Returns the added Software. */
  claimGift: (id: string) => Software | undefined;
  buyStock: (id: string, shares: number) => { ok: boolean; cost: number };
  sellStock: (id: string, shares: number) => { ok: boolean; revenue: number };
  /** Open a short position (a bet the price will fall — e.g. before you hack it). */
  openShort: (id: string, shares: number) => { ok: boolean };
  /** Cover part/all of a short. Returns realised P/L (negative = loss). */
  closeShort: (id: string, shares: number) => { ok: boolean; pnl: number };
  /** Total open short notional (shares × basis). */
  shortExposure: () => number;
  setStockPrices: (next: { id: string; price: number; change: number }[]) => void;
  shockStock: (companyId: string, dropPercent: number) => void;
  portfolioValue: () => number;
  gainRating: (n: number) => void;
  /** Shift the underground standing (clamped; never gates a mechanic). */
  shiftEthics: (n: number) => void;
  /**
   * Has the standing left the rung the scene last remarked on? Returns the
   * crossing and marks it spoken-for, so the caller can say it exactly once.
   * Drained from `gameStore.tick`, which owns mail and toasts — the standing
   * cannot reach those from here without closing a store ring.
   */
  consumeStandingCrossing: () => (RungCrossing & { remark: number }) | null;
  setFaction: (f: Faction) => void;
  markMissionCompleted: (id: string) => void;
  recordHack: () => void;
  recordTraceEscape: () => void;
  addAsset: (a: StolenAsset) => void;
  /** True if this exact file was already pulled off this host before. */
  hasExfiltrated: (serverId: string, fileName: string) => boolean;
  /** Mark a file as exfiltrated so future grabs of it flood the market. */
  recordExfiltration: (serverId: string, fileName: string) => void;
  /** Add a track to the collection. Idempotent — re-finding one is harmless. */
  unlockTrack: (id: string) => boolean;
  hasTrack: (id: string) => boolean;
  sellAsset: (id: string) => { ok: boolean; revenue: number };
  /** Spend an asset on its non-cash use (reveal / credential / key). Can't resell. */
  useAsset: (id: string) => { ok: boolean };
  markAssetDelivered: (id: string) => void;
  addHeat: (n: number) => void;
  decayHeat: () => void;
  /**
   * Your own rap sheet — convictions the world hangs on you (getting traced home
   * writes "unauthorised systems access"). Surfaces as a real, growing record on
   * the Criminal Database that you can reconnect and scrub. The diegetic face of
   * heat. See FileSystemEngine (player record) + legalStore.openCase.
   */
  convictions: { charge: string; tick: number }[];
  addConviction: (charge: string, tick: number) => void;
  /** Wipe your own criminal record (reconnect-and-scrub). */
  scrubConvictions: () => void;
  /** Lose the single best (highest-version) tool as a "burned identity" cost. */
  burnBestSoftware: () => string | null;
  /** Store a phished credential (replaces any existing one for that server). */
  addCredential: (c: Credential) => void;
  /**
   * SIM-swap a target server's maintainer (Telecom sector). Intercepting their
   * 2FA yields a working login: grants a credential for that server through the
   * SAME seam a phished credential uses, so it pre-solves the auth phase and
   * lights the Sentinel blind spot (isMaintainerPhished) with no new consume
   * site. Rotates on the usual credential clock.
   */
  simSwapMaintainer: (serverId: string, currentTick: number, quality?: number) => void;
  /**
   * Forge a federation token by breaching an Identity Provider (SSO). Mints a
   * time-boxed credential for every downstream tenant the IdP federates — the
   * supply-chain pivot. Reuses the credential seam, so each token pre-solves the
   * auth phase only (never the whole break-in) and is consumed / prunes exactly
   * like a phished credential. Returns the tenant ids it opened.
   */
  forgeFederationToken: (
    idpServerId: string,
    tenantIds: string[],
    currentTick: number,
  ) => string[];
  /** Non-consuming lookup of a held credential for a server. */
  credentialFor: (serverId: string) => Credential | undefined;
  /** Take + remove the credential for a server (used at the auth phase). */
  consumeCredential: (serverId: string) => Credential | undefined;
  /** Rotate out aged credentials; returns the server ids that just went cold. */
  pruneStaleCredentials: (currentTick: number) => string[];
  /**
   * Captured system images the player is enumerating offline (the Cold
   * Approach). Only the player's *standing* against an image is kept — the
   * image itself is regenerated from (server id, world seed) on demand, per
   * §10 "save the seed, not the output". Persisted.
   */
  /**
   * Captured Intel — the seen set of identity records the player has read. We
   * persist the KEYS (identityId + kind + host); the dossier content is
   * re-derived from IdentityEngine at render. Idempotent by (identityId, kind).
   */
  capturedIntel: CapturedRecord[];
  /** Remember an identity record the player just read. First-seen tick wins. */
  captureRecord: (
    identityId: string,
    kind: RecordKind,
    serverId: string,
    tick: number,
  ) => void;
  /**
   * Discrete non-person facts learned — a Cold Approach login (the one the game
   * used to throw away), internal hosts, tokens. A note you took: stored as
   * learned, idempotent by (serverId, kind, value).
   */
  capturedFacts: CapturedFact[];
  captureFact: (fact: Omit<CapturedFact, 'tick'>, tick: number) => void;
  /**
   * Power-user shell aliases (#208): `name → body`, where a body is one or more
   * `;`-separated commands. Persisted so a routine survives a reload — the
   * previous owner's scripts, left on the gateway. Set/cleared from the shell.
   */
  shellAliases: Record<string, string>;
  setAlias: (name: string, body: string) => void;
  removeAlias: (name: string) => void;
  coldImages: ColdImage[];
  /** Pull an image of a target. Costs heat, never trace. Idempotent per host. */
  pullColdImage: (serverId: string, currentTick: number) => ColdImage;
  coldImageFor: (serverId: string) => ColdImage | undefined;
  /**
   * Reconstructions in progress. `[ ENUM ]` starts one of these instead of
   * granting an image outright; it completes over ticks and then banks a
   * `ColdImage`. Persisted so a queued job survives a reload.
   */
  coldJobs: ColdJob[];
  /**
   * Start a reconstruction of a target. Charges the image-pull heat (once, at
   * start), sets the duration + completeness from the current scanner, and
   * refuses if the target already has an image or job, or the queue is full.
   * Returns the job, or null if refused (with a reason).
   */
  startColdJob: (
    serverId: string,
    currentTick: number,
  ) => { job: ColdJob | null; reason?: 'held' | 'in_flight' | 'queue_full' };
  coldJobFor: (serverId: string) => ColdJob | undefined;
  /** Advance reconstructions; banks the finished ones. Returns their ids. */
  tickColdJobs: (currentTick: number) => string[];
  /**
   * Apply a found full-disk dump: bank a complete (completeness 1) image of the
   * host it captures, above whatever the scanner would reconstruct. Replaces a
   * shallower held capture; never downgrades a fuller one already held, and
   * cancels any reconstruction still in flight for it. Returns whether it took.
   */
  applyFoundDump: (serverId: string, currentTick: number) => boolean;
  /**
   * Charge enumeration noise. Applies any threshold heat, and burns the image
   * (discarding it) at the ceiling. Returns what happened so the caller can
   * say so on screen — the cost of a sweep must never be silent.
   */
  addColdNoise: (
    serverId: string,
    amount: number,
    wasRead?: boolean,
  ) => { noise: number; heat: number; burned: boolean };
  /** Record that a chain link's evidence has been read. */
  bankColdLink: (serverId: string, linkId: string) => void;
  /** Discard an image (exploit built, burned, or abandoned). */
  discardColdImage: (serverId: string) => void;
  /** Drop images the host has since moved on from; returns the ids dropped. */
  pruneStaleColdImages: (currentTick: number) => string[];
  /**
   * Non-login exploits (the `proxy` / `file` doors) banked from a finished
   * Cold Approach. The `auth` door is a credential and lives in `credentials`.
   * Perishable on the credential clock. Persisted.
   */
  coldPayouts: ColdPayout[];
  /**
   * Bank a finished exploit. Enforces the one-door rule at the single point it
   * can be broken: banking any door for a server first clears every other cold
   * door (credential or payout) for that server. `auth` lands as a credential;
   * `proxy` / `file` land as a ColdPayout.
   */
  bankColdExploit: (
    serverId: string,
    kind: PayoutKind,
    quality: number,
    currentTick: number,
    detail?: string,
  ) => void;
  /** Non-consuming lookup of a fresh non-login door for a server. */
  coldPayoutFor: (serverId: string, currentTick: number) => ColdPayout | undefined;
  /** Take + remove a non-login door (consumed at its minigame). */
  consumeColdPayout: (serverId: string) => ColdPayout | undefined;
  /** Rotate out aged cold payouts; returns the server ids that just went cold. */
  pruneStaleColdPayouts: (currentTick: number) => string[];
  /** Set the tool kit for the next hack (picker), or null to fall back to default. */
  setPendingLoadout: (loadout: LoadoutEntry[] | null) => void;
  /** Best-affordable default kit for the current software + hardware. */
  defaultLoadout: () => LoadoutEntry[];
  /**
   * Approach-burn: a failed pretext is flagged for a server until `untilTick`,
   * so re-using it there scores worse until the flag decays (see
   * PhishingEngine.evaluateLure). Persisted.
   */
  pretextFlags: Array<{ serverId: string; pretext: PhishPretext; untilTick: number }>;
  flagPretext: (serverId: string, pretext: PhishPretext, untilTick: number) => void;
  isPretextFlagged: (
    serverId: string,
    pretext: PhishPretext,
    currentTick: number,
  ) => boolean;
  /**
   * Has the player socially-engineered this target's maintainer? True if a
   * phished credential is held for the server (any active pretext also counts).
   * Used to boot the target's AI Sentinel half-blind (SentinelEngine).
   */
  isMaintainerPhished: (serverId: string, currentTick: number) => boolean;
  resetAll: () => void;
}

/**
 * The stock board the previous owner left behind. Exported because it is also
 * the FLOOR creditors strip you back to on a default (#303) — one authority for
 * "what a bare gateway is", rather than a second copy in the finance engine.
 */
export const DEFAULT_HARDWARE: PlayerHardware = {
  cpuSlots: 2,
  cpuLevel: 1,
  ramGb: 4,
  modemSpeed: 1,
  encryption: 1,
  scanner: 1,
  // No traffic monitor on the stock board — it only picks up the boxes
  // wired straight to your gateway, and only as anonymous blips.
  sensor: 0,
  gpu: 0,
  // The stolen board has no audio hardware at all. Silence is the default
  // state of this machine, and buying your way out of it is the point.
  soundcard: 0,
  // No motion sensor either — the previous owner never expected to be found.
  motion: 0,
};

// Ceiling per axis. Deeper than the old 5/8 tiers so a flush wallet can't buy
// the whole tree in an evening — late upgrades are a long-tail credit sink.
export const HARDWARE_CAPS: Record<
  'cpuSlots' | 'cpuLevel' | 'ramGb' | 'modemSpeed' | 'encryption' | 'scanner' | 'sensor' | 'gpu' | 'soundcard' | 'motion',
  number
> = {
  cpuSlots: 12,
  cpuLevel: 8,
  ramGb: 256,
  modemSpeed: 8,
  encryption: 8,
  scanner: 5,
  sensor: 4,
  gpu: 6,
  soundcard: 4,
  motion: 3,
};

/** Curve exponent — each level roughly doubles the last (was 1.8). */
const HARDWARE_COST_GROWTH = 2.0;

const DEFAULT_MASTERY: MasteryState = {
  proxy_bypass: 0,
  password_cracker: 0,
  log_deleter: 0,
  access_terminal: 0,
  bank_wash: 0,
  social_engineering: 0,
  lan_infil: 0,
};

const MASTERY_LABELS: Record<MasteryCategory, string> = {
  proxy_bypass: 'PROXY BYPASS',
  password_cracker: 'PASSWORD CRACK',
  log_deleter: 'LOG SCRUB',
  access_terminal: 'ACCESS TERMINAL',
  bank_wash: 'BANK WASH',
  social_engineering: 'SOCIAL ENGINEERING',
  lan_infil: 'LAN INFILTRATION',
};

const STARTER_SOFTWARE = STARTER_SOFTWARE_IDS
  .map((id) => getSoftwareById(id))
  .filter((s): s is Software => Boolean(s));

const HARDWARE_BASE_COST: Record<
  'cpuSlots' | 'cpuLevel' | 'ramGb' | 'modemSpeed' | 'encryption' | 'scanner' | 'sensor' | 'gpu' | 'soundcard' | 'motion',
  number
> = {
  cpuSlots: 1800,
  cpuLevel: 4200,
  ramGb: 2400,
  modemSpeed: 1400,
  encryption: 5000,
  scanner: 1600,
  sensor: 2200,
  gpu: 4500,
  // Deliberately the cheapest axis in the game. A sound card buys atmosphere,
  // not capability, and must never compete with a cracker for the same credits.
  soundcard: 1200,
  // Cheap, like the sound card: it buys a sense, never a capability.
  motion: 1500,
};

/** Push the rap sheet to the file system so the Criminal DB re-renders it. */
function publishRapSheet(convictions: { charge: string; tick: number }[]): void {
  setPlayerRapSheet(convictions);
  FileSystemEngine.clearCache();
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  hardware: { ...DEFAULT_HARDWARE },
  software: [...STARTER_SOFTWARE],
  rating: 4,
  ethics: 0,
  announcedRung: EthicsEngine.NEUTRAL_RUNG_INDEX,
  standingRemarks: 0,
  faction: 'neutral',
  convictions: [],
  completedMissions: [],
  stocks: STOCK_TICKERS.map((s) => ({ ...s })),
  vault: [],
  totalHacks: 0,
  totalTraceEscapes: 0,
  peopleBurned: 0,
  systemsDestroyed: 0,
  highSecBreaches: 0,
  mastery: { ...DEFAULT_MASTERY },
  heat: 0,
  credentials: [],
  pendingLoadout: null,
  giftedSoftwareIds: [],
  exfiltratedFiles: [],
  unlockedTrackIds: [],
  pretextFlags: [],
  coldImages: [],
  coldJobs: [],
  capturedIntel: [],
  capturedFacts: [],
  shellAliases: {},
  coldPayouts: [],

  gainMastery: (category, targetSecurity, perfect) => {
    const prev = get().mastery[category];
    const gain = MasteryEngine.gainForCompletion(targetSecurity, perfect);
    const { next, crossed } = MasteryEngine.applyGain(prev, gain);
    if (next === prev) return;
    set((s) => ({ mastery: { ...s.mastery, [category]: next } }));
    crossed.forEach((milestone) => {
      useUIStore.getState().pushToast({
        kind: 'achievement',
        title: `MUSCLE MEMORY · ${MASTERY_LABELS[category]}`,
        body: `mastery ${milestone}/100 — your timing margin just got wider`,
        ttl: 6500,
      });
    });
  },

  hasSoftware: (category) =>
    [...get().software]
      .sort((a, b) => b.version - a.version)
      .find((s) => s.category === category),

  usableSoftware: (category) => {
    const hw = get().hardware;
    const runnable = [...get().software]
      .filter((s) => s.category === category && RequirementsEngine.canRun(s, hw))
      .sort((a, b) => b.version - a.version);
    // In a live hack, only the tools you loaded are available — a tool left
    // behind can't be used this session. Out of session, every runnable tool is.
    const loadout = useNetworkStore.getState().session?.loadout;
    if (!loadout) return runnable;
    const allowed = new Set(
      loadout.filter((l) => l.category === category).map((l) => l.toolId),
    );
    return runnable.filter((s) => allowed.has(s.id));
  },

  traceFidelity: () => {
    const hw = get().hardware;
    const best = [...get().software]
      .filter(
        (s) => s.category === 'trace_tracker' && RequirementsEngine.canRun(s, hw),
      )
      .sort((a, b) => b.version - a.version)[0];
    return TraceReadout.fidelityFor(best);
  },

  hardwareUpgradeCost: (slot) => {
    const hw = get().hardware;
    const base = HARDWARE_BASE_COST[slot];
    // Effective "level" driving the curve. ram doubles per tier so we count
    // doublings; gpu starts at 0 so shift by 1 to keep the first buy at `base`.
    const levels: Record<typeof slot, number> = {
      cpuSlots: hw.cpuSlots,
      cpuLevel: hw.cpuLevel,
      ramGb: Math.log2(hw.ramGb),
      modemSpeed: hw.modemSpeed,
      encryption: hw.encryption,
      scanner: hw.scanner,
      // sensor starts at 0 (no module), so shift by 1 to keep the first buy at `base`.
      sensor: hw.sensor + 1,
      gpu: hw.gpu + 1,
      // Same shift: an empty audio slot is tier 0, so the first card is `base`.
      soundcard: hw.soundcard + 1,
      // Empty slot is tier 0, so the first sensor costs `base`.
      motion: hw.motion + 1,
    };
    return Math.round(base * Math.pow(HARDWARE_COST_GROWTH, levels[slot] - 1));
  },

  upgradeHardware: (slot) => {
    const cost = get().hardwareUpgradeCost(slot);
    const hw = get().hardware;
    const currentValue = hw[slot];
    if (currentValue >= HARDWARE_CAPS[slot]) return { ok: false, cost };
    const next = { ...hw };
    if (slot === 'ramGb') next.ramGb = Math.min(HARDWARE_CAPS.ramGb, hw.ramGb * 2);
    else next[slot] = (currentValue as number) + 1;
    set({ hardware: next });
    return { ok: true, cost };
  },

  buySoftware: (id, opts) => {
    const def = SOFTWARE_CATALOG.find((s) => s.id === id);
    if (!def) return { ok: false, cost: 0 };
    const owned = get().software.find((s) => s.id === id);
    if (owned) return { ok: false, cost: 0 };
    const offer = VendorEngine.offerFor(def, get().ethics);
    if (!offer.sellable && !opts?.bypassStanding) {
      return { ok: false, cost: 0, refusal: offer.refusal };
    }
    set({ software: [...get().software, def] });
    return { ok: true, cost: offer.price };
  },

  vendorOffer: (id) => {
    const def = SOFTWARE_CATALOG.find((s) => s.id === id);
    return def ? VendorEngine.offerFor(def, get().ethics) : null;
  },

  grantGift: (id) => {
    const def = SOFTWARE_CATALOG.find((s) => s.id === id);
    if (!def) return false;
    if (get().software.some((s) => s.id === id)) return false;
    if (get().giftedSoftwareIds.includes(id)) return false;
    set((s) => ({ giftedSoftwareIds: [...s.giftedSoftwareIds, id] }));
    return true;
  },

  claimGift: (id) => {
    if (!get().giftedSoftwareIds.includes(id)) return undefined;
    const def = SOFTWARE_CATALOG.find((s) => s.id === id);
    set((s) => ({
      giftedSoftwareIds: s.giftedSoftwareIds.filter((g) => g !== id),
      software: def && !s.software.some((x) => x.id === id)
        ? [...s.software, def]
        : s.software,
    }));
    return def;
  },

  buyStock: (id, shares) => {
    const stock = get().stocks.find((s) => s.companyId === id);
    if (!stock || shares <= 0) return { ok: false, cost: 0 };
    const cost = Math.round(stock.price * shares);
    const newValue = get().portfolioValue() + cost;
    if (newValue > STOCK_PORTFOLIO_CAP) return { ok: false, cost: 0 };
    set({
      stocks: get().stocks.map((s) =>
        s.companyId === id ? { ...s, sharesOwned: s.sharesOwned + shares } : s,
      ),
    });
    return { ok: true, cost };
  },

  sellStock: (id, shares) => {
    const stock = get().stocks.find((s) => s.companyId === id);
    if (!stock || shares <= 0 || stock.sharesOwned < shares)
      return { ok: false, revenue: 0 };
    const revenue = Math.round(stock.price * shares);
    set({
      stocks: get().stocks.map((s) =>
        s.companyId === id ? { ...s, sharesOwned: s.sharesOwned - shares } : s,
      ),
    });
    return { ok: true, revenue };
  },

  openShort: (id, shares) => {
    const stock = get().stocks.find((s) => s.companyId === id);
    if (!stock || shares <= 0) return { ok: false };
    const notional = stock.price * shares;
    if (get().shortExposure() + notional > SHORT_EXPOSURE_CAP) {
      return { ok: false };
    }
    set({
      stocks: get().stocks.map((s) => {
        if (s.companyId !== id) return s;
        const prevShares = s.shortShares ?? 0;
        const prevBasis = s.shortBasis ?? 0;
        const nextShares = prevShares + shares;
        // Volume-weighted average basis across adds.
        const nextBasis =
          (prevBasis * prevShares + s.price * shares) / nextShares;
        return { ...s, shortShares: nextShares, shortBasis: +nextBasis.toFixed(2) };
      }),
    });
    return { ok: true };
  },

  closeShort: (id, shares) => {
    const stock = get().stocks.find((s) => s.companyId === id);
    const held = stock?.shortShares ?? 0;
    if (!stock || shares <= 0 || held < shares) return { ok: false, pnl: 0 };
    const pnl = shortPnl(stock.shortBasis ?? stock.price, stock.price, shares);
    set({
      stocks: get().stocks.map((s) => {
        if (s.companyId !== id) return s;
        const remaining = (s.shortShares ?? 0) - shares;
        return {
          ...s,
          shortShares: remaining,
          shortBasis: remaining > 0 ? s.shortBasis : undefined,
        };
      }),
    });
    return { ok: true, pnl };
  },

  shortExposure: () =>
    get().stocks.reduce(
      (acc, s) => acc + (s.shortShares ?? 0) * (s.shortBasis ?? 0),
      0,
    ),

  setStockPrices: (next) =>
    set({
      stocks: get().stocks.map((s) => {
        const upd = next.find((n) => n.id === s.companyId);
        return upd
          ? {
              ...s,
              price: upd.price,
              change: upd.change,
              history: pushHistory(s.history, s.price, upd.price),
            }
          : s;
      }),
    }),

  shockStock: (companyId, dropPercent) =>
    set({
      stocks: get().stocks.map((s) => {
        if (s.companyId !== companyId) return s;
        const price = Math.max(
          0.5,
          +(s.price * (1 - dropPercent / 100)).toFixed(2),
        );
        return {
          ...s,
          price,
          change: -dropPercent,
          history: pushHistory(s.history, s.price, price),
        };
      }),
    }),

  portfolioValue: () =>
    get().stocks.reduce((acc, s) => acc + s.price * s.sharesOwned, 0),

  gainRating: (n) => set((s) => ({ rating: Math.min(100, s.rating + n) })),

  // Clamped HERE, at the one place the axis moves, rather than at each caller
  // — the same reasoning that put the credit-rating ratchet inside the tick.
  // Unbounded it ran to −1,600 over a career, which leaves no scale to put
  // names on and no reachable top rung (#320).
  shiftEthics: (n) =>
    set((s) => ({ ethics: EthicsEngine.clamp(s.ethics + n) })),

  consumeStandingCrossing: () => {
    const s = get();
    const crossing = EthicsEngine.crossingFrom(s.announcedRung, s.ethics);
    if (!crossing) return null;
    const remark = s.standingRemarks;
    set({ announcedRung: crossing.toIndex, standingRemarks: remark + 1 });
    return { ...crossing, remark };
  },

  setFaction: (f) => set({ faction: f }),

  markMissionCompleted: (id) =>
    set((s) =>
      s.completedMissions.includes(id)
        ? s
        : { completedMissions: [...s.completedMissions, id] },
    ),

  recordHack: () => set((s) => ({ totalHacks: s.totalHacks + 1 })),
  recordTraceEscape: () =>
    set((s) => ({ totalTraceEscapes: s.totalTraceEscapes + 1 })),

  recordDeed: (type) =>
    set((s) => ({
      peopleBurned: s.peopleBurned + (ObituaryEngine.burnsAPerson(type) ? 1 : 0),
      systemsDestroyed:
        s.systemsDestroyed + (ObituaryEngine.destroysASystem(type) ? 1 : 0),
    })),

  recordBreach: (securityLevel) =>
    set((s) => ({
      highSecBreaches:
        s.highSecBreaches + (ObituaryEngine.isHighSecurity(securityLevel) ? 1 : 0),
    })),

  addAsset: (a) =>
    set((s) => ({ vault: [a, ...s.vault].slice(0, 200) })),

  hasExfiltrated: (serverId, fileName) =>
    get().exfiltratedFiles.includes(`${serverId}:${fileName}`),

  recordExfiltration: (serverId, fileName) => {
    const key = `${serverId}:${fileName}`;
    if (get().exfiltratedFiles.includes(key)) return;
    // Cap the ledger so a marathon session can't grow it unboundedly.
    set((s) => ({ exfiltratedFiles: [...s.exfiltratedFiles, key].slice(-500) }));
  },

  unlockTrack: (id) => {
    if (get().unlockedTrackIds.includes(id)) return false;
    set((s) => ({ unlockedTrackIds: [...s.unlockedTrackIds, id] }));
    return true;
  },

  hasTrack: (id) => get().unlockedTrackIds.includes(id),

  captureRecord: (identityId, kind, serverId, tick) => {
    // Idempotent by (identityId, kind): re-reading a record you've already seen
    // never duplicates it and never overwrites the first-seen tick/host.
    if (
      get().capturedIntel.some(
        (r) => r.identityId === identityId && r.kind === kind,
      )
    ) {
      return;
    }
    set((s) => ({
      capturedIntel: [...s.capturedIntel, { identityId, kind, serverId, tick }],
    }));
  },

  captureFact: (fact, tick) => {
    // Idempotent by (serverId, kind, value): learning the same login twice is
    // one fact.
    if (
      get().capturedFacts.some(
        (f) => f.serverId === fact.serverId && f.kind === fact.kind && f.value === fact.value,
      )
    ) {
      return;
    }
    set((s) => ({ capturedFacts: [...s.capturedFacts, { ...fact, tick }] }));
  },

  setAlias: (name, body) =>
    set((s) => ({ shellAliases: { ...s.shellAliases, [name]: body } })),

  removeAlias: (name) =>
    set((s) => {
      const next = { ...s.shellAliases };
      delete next[name];
      return { shellAliases: next };
    }),

  sellAsset: (id) => {
    const asset = get().vault.find((a) => a.id === id);
    if (!asset || asset.sold || asset.delivered || asset.used) {
      return { ok: false, revenue: 0 };
    }
    set((s) => ({
      vault: s.vault.map((a) =>
        a.id === id ? { ...a, sold: true } : a,
      ),
    }));
    return { ok: true, revenue: asset.saleValue };
  },

  useAsset: (id) => {
    const asset = get().vault.find((a) => a.id === id);
    if (!asset || asset.sold || asset.delivered || asset.used) return { ok: false };
    set((s) => ({
      vault: s.vault.map((a) => (a.id === id ? { ...a, used: true } : a)),
    }));
    return { ok: true };
  },

  markAssetDelivered: (id) =>
    set((s) => ({
      vault: s.vault.map((a) =>
        a.id === id ? { ...a, delivered: true } : a,
      ),
    })),

  addHeat: (n) =>
    set((s) => ({ heat: Math.max(0, Math.min(100, s.heat + n)) })),

  addConviction: (charge, tick) => {
    set((s) => ({ convictions: [...s.convictions, { charge, tick }] }));
    publishRapSheet(get().convictions);
  },

  scrubConvictions: () => {
    set({ convictions: [] });
    publishRapSheet([]);
  },

  decayHeat: () => set((s) => (s.heat > 0 ? { heat: s.heat - 1 } : s)),

  addCredential: (c) =>
    set((s) => ({
      credentials: [
        ...s.credentials.filter((x) => x.serverId !== c.serverId),
        c,
      ],
    })),

  simSwapMaintainer: (serverId, currentTick, quality = 0.9) => {
    // Reuse the credential seam: a strong (but not flawless) login, rotating on
    // the usual clock. isMaintainerPhished + credentialFor both read it.
    get().addCredential({
      serverId,
      quality,
      rotatesAtTick: currentTick + CREDENTIAL_ROTATE_TICKS,
    });
  },

  forgeFederationToken: (idpServerId, tenantIds, currentTick) => {
    // A trust bypass: full auth pre-solve on each federated tenant for the
    // window. Time-boxed tighter than a phished credential — a stolen SSO token
    // is the most perishable key there is.
    const rotatesAtTick = currentTick + FEDERATION_TOKEN_TICKS;
    const opened = [...new Set(tenantIds)];
    opened.forEach((serverId) =>
      get().addCredential({
        serverId,
        quality: 1,
        rotatesAtTick,
        federationSourceId: idpServerId,
      }),
    );
    return opened;
  },

  credentialFor: (serverId) =>
    get().credentials.find((c) => c.serverId === serverId),

  consumeCredential: (serverId) => {
    const cred = get().credentials.find((c) => c.serverId === serverId);
    if (!cred) return undefined;
    set((s) => ({
      credentials: s.credentials.filter((c) => c.serverId !== serverId),
    }));
    return cred;
  },

  /**
   * Rotate out phished credentials the maintainer has aged past — the dawdle
   * tax. Returns the server ids that just went cold so the caller can harden
   * them (you scouted, sat on it, they tightened the door). See gameStore.tick.
   */
  pruneStaleCredentials: (currentTick) => {
    const stale = get().credentials.filter(
      (c) => !PhishingEngine.credentialFresh(c, currentTick),
    );
    if (stale.length === 0) return [];
    set((s) => ({
      credentials: s.credentials.filter((c) =>
        PhishingEngine.credentialFresh(c, currentTick),
      ),
    }));
    return stale.map((c) => c.serverId);
  },

  // ── Cold Approach ────────────────────────────────────────────────────────

  pullColdImage: (serverId, currentTick) => {
    const held = get().coldImages.find((i) => i.serverId === serverId);
    // Re-opening a target you are already enumerating must not cost again, and
    // must not wipe the evidence you have banked against it.
    if (held) return held;
    // How much of the host your rig could reconstruct is a function of the
    // scanner — a partial capture is the norm, a full disk is a maxed rig.
    const completeness = ColdEngine.completenessForScanner(get().hardware.scanner);
    const image: ColdImage = {
      serverId, acquiredTick: currentTick, found: [], noise: 0, reads: 0, completeness,
    };
    set((s) => ({
      coldImages: [...s.coldImages, image],
      heat: Math.max(0, Math.min(100, s.heat + IMAGE_PULL_HEAT)),
    }));
    return image;
  },

  coldImageFor: (serverId) => get().coldImages.find((i) => i.serverId === serverId),

  startColdJob: (serverId, currentTick) => {
    const s = get();
    if (s.coldImages.some((i) => i.serverId === serverId)) return { job: null, reason: 'held' };
    if (s.coldJobs.some((j) => j.serverId === serverId)) return { job: null, reason: 'in_flight' };
    if (s.coldJobs.length >= COLD_JOB_CAP) return { job: null, reason: 'queue_full' };

    const scanner = s.hardware.scanner;
    const job: ColdJob = {
      serverId,
      startTick: currentTick,
      doneTick: currentTick + ColdEngine.reconstructionTicksFor(scanner),
      completeness: ColdEngine.completenessForScanner(scanner),
    };
    set((st) => ({
      coldJobs: [...st.coldJobs, job],
      // Charged once, at start — a queued scrape you never open still cost you.
      heat: Math.max(0, Math.min(100, st.heat + IMAGE_PULL_HEAT)),
    }));
    return { job };
  },

  coldJobFor: (serverId) => get().coldJobs.find((j) => j.serverId === serverId),

  tickColdJobs: (currentTick) => {
    const done = get().coldJobs.filter((j) => currentTick >= j.doneTick);
    if (done.length === 0) return [];
    set((st) => ({
      coldJobs: st.coldJobs.filter((j) => currentTick < j.doneTick),
      coldImages: [
        ...st.coldImages,
        // No heat here — the reconstruction was paid for when it started.
        ...done.map((j) => ({
          serverId: j.serverId,
          acquiredTick: currentTick,
          found: [],
          noise: 0,
          reads: 0,
          completeness: j.completeness,
        })),
      ],
    }));
    return done.map((j) => j.serverId);
  },

  applyFoundDump: (serverId, currentTick) => {
    const held = get().coldImages.find((i) => i.serverId === serverId);
    // A found dump is a complete capture. Never downgrade a fuller one already
    // held (belt-and-suspenders — a full dump can't be beaten, but the rule is
    // explicit rather than assumed).
    if (held && (held.completeness ?? 1) >= 1) return false;
    set((s) => ({
      coldJobs: s.coldJobs.filter((j) => j.serverId !== serverId),
      coldImages: [
        ...s.coldImages.filter((i) => i.serverId !== serverId),
        {
          serverId,
          acquiredTick: currentTick,
          found: held?.found ?? [],
          noise: held?.noise ?? 0,
          reads: held?.reads ?? 0,
          completeness: 1,
        },
      ],
    }));
    return true;
  },

  addColdNoise: (serverId, amount, wasRead = false) => {
    const held = get().coldImages.find((i) => i.serverId === serverId);
    if (!held) return { noise: 0, heat: 0, burned: false };

    const noise = held.noise + amount;
    const heat = ColdEngine.noiseHeat(held.noise, noise);
    const burned = ColdEngine.isBurned(noise);
    const reads = (held.reads ?? 0) + (wasRead ? 1 : 0);

    set((s) => ({
      coldImages: burned
        ? s.coldImages.filter((i) => i.serverId !== serverId)
        : s.coldImages.map((i) =>
            i.serverId === serverId ? { ...i, noise, reads } : i,
          ),
      heat: Math.max(
        0,
        Math.min(100, s.heat + heat + (burned ? NOISE_BURN_HEAT : 0)),
      ),
    }));
    return { noise, heat, burned };
  },

  bankColdLink: (serverId, linkId) =>
    set((s) => ({
      coldImages: s.coldImages.map((i) =>
        i.serverId === serverId && !i.found.includes(linkId)
          ? { ...i, found: [...i.found, linkId] }
          : i,
      ),
    })),

  discardColdImage: (serverId) =>
    set((s) => ({ coldImages: s.coldImages.filter((i) => i.serverId !== serverId) })),

  pruneStaleColdImages: (currentTick) => {
    const stale = get().coldImages.filter((i) => ColdEngine.isStale(i, currentTick));
    if (stale.length === 0) return [];
    set((s) => ({
      coldImages: s.coldImages.filter((i) => !ColdEngine.isStale(i, currentTick)),
    }));
    return stale.map((i) => i.serverId);
  },

  bankColdExploit: (serverId, kind, quality, currentTick, detail) => {
    const rotatesAtTick = currentTick + CREDENTIAL_ROTATE_TICKS;
    // The one-door rule, enforced at the single place it could break: whatever
    // door this server opens, it replaces every other door already held for it.
    set((s) => ({
      credentials: s.credentials.filter(
        (c) => !(c.serverId === serverId && c.coldSourceId),
      ),
      coldPayouts: s.coldPayouts.filter((p) => p.serverId !== serverId),
    }));
    if (kind === 'auth') {
      get().addCredential({
        serverId,
        quality,
        rotatesAtTick,
        coldSourceId: `cold:${serverId}`,
      });
      return;
    }
    set((s) => ({
      coldPayouts: [...s.coldPayouts, { serverId, kind, quality, detail, rotatesAtTick }],
    }));
  },

  coldPayoutFor: (serverId, currentTick) =>
    get().coldPayouts.find(
      (p) => p.serverId === serverId && PhishingEngine.credentialFresh(p, currentTick),
    ),

  consumeColdPayout: (serverId) => {
    const payout = get().coldPayouts.find((p) => p.serverId === serverId);
    if (!payout) return undefined;
    set((s) => ({ coldPayouts: s.coldPayouts.filter((p) => p.serverId !== serverId) }));
    return payout;
  },

  pruneStaleColdPayouts: (currentTick) => {
    const stale = get().coldPayouts.filter(
      (p) => !PhishingEngine.credentialFresh(p, currentTick),
    );
    if (stale.length === 0) return [];
    set((s) => ({
      coldPayouts: s.coldPayouts.filter((p) =>
        PhishingEngine.credentialFresh(p, currentTick),
      ),
    }));
    return stale.map((p) => p.serverId);
  },

  setPendingLoadout: (loadout) => set({ pendingLoadout: loadout }),

  defaultLoadout: () =>
    LoadoutEngine.defaultLoadout(get().software, get().hardware),

  flagPretext: (serverId, pretext, untilTick) =>
    set((s) => ({
      pretextFlags: [
        ...s.pretextFlags.filter(
          (f) => !(f.serverId === serverId && f.pretext === pretext),
        ),
        { serverId, pretext, untilTick },
      ].slice(-50),
    })),

  isPretextFlagged: (serverId, pretext, currentTick) =>
    get().pretextFlags.some(
      (f) =>
        f.serverId === serverId &&
        f.pretext === pretext &&
        f.untilTick > currentTick,
    ),

  isMaintainerPhished: (serverId, currentTick) =>
    get().credentials.some(
      (c) => c.serverId === serverId && PhishingEngine.credentialFresh(c, currentTick),
    ) ||
    get().pretextFlags.some(
      (f) => f.serverId === serverId && f.untilTick > currentTick,
    ),

  burnBestSoftware: () => {
    const sw = get().software;
    // Keep at least one tool per starter category so the player is crippled,
    // not bricked. Burn the single highest-version tool above that floor.
    if (sw.length <= STARTER_SOFTWARE.length) return null;
    const best = [...sw].sort((a, b) => b.version - a.version)[0];
    if (!best) return null;
    set((s) => ({
      software: s.software.filter((x) => x.id !== best.id),
      heat: Math.max(0, s.heat - 40),
    }));
    useUIStore.getState().pushToast({
      kind: 'warning',
      title: 'IDENTITY BURNED',
      body: `They seized your ${best.name} v${best.version}. Heat cooled — for now.`,
      ttl: 7000,
    });
    return best.name;
  },

  resetAll: () => {
    publishRapSheet([]); // a new identity has a clean record
    set({
      hardware: { ...DEFAULT_HARDWARE },
      software: [...STARTER_SOFTWARE],
      rating: 4,
      ethics: 0,
      announcedRung: EthicsEngine.NEUTRAL_RUNG_INDEX,
      standingRemarks: 0,
      faction: 'neutral',
      convictions: [],
      completedMissions: [],
      stocks: STOCK_TICKERS.map((s) => ({ ...s })),
      vault: [],
      totalHacks: 0,
      totalTraceEscapes: 0,
  peopleBurned: 0,
  systemsDestroyed: 0,
  highSecBreaches: 0,
      mastery: { ...DEFAULT_MASTERY },
      heat: 0,
      credentials: [],
      pendingLoadout: null,
      giftedSoftwareIds: [],
      exfiltratedFiles: [],
      // A new identity is a new gateway. The card went down with the old one,
      // and so did the collection — consistent with every other hardware axis.
      unlockedTrackIds: [],
      pretextFlags: [],
      coldImages: [],
      coldJobs: [],
      capturedIntel: [],
      capturedFacts: [],
      shellAliases: {},
      coldPayouts: [],
    });
  },
}));
