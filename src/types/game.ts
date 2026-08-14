import type { SecurityLevel } from './network';

export interface GameClock {
  tick: number;
  speed: number;
  paused: boolean;
}

export interface Credits {
  amount: number;
}

export interface PlayerIdentity {
  handle: string;
  gatewayId: string;
}
// NB: reputation lives on `playerStore.rating` — the single authority. This
// interface used to carry its own `rating` that nothing read and that already
// disagreed with the real one (1 vs 4 at boot). Per-identity reputation for the
// Phase-6 roster belongs on the save slot (`SlotMeta.rating`), which already
// derives it from playerStore.

export type AppType =
  | 'terminal'
  | 'mail'
  | 'missions'
  | 'netmap'
  | 'store'
  | 'hardware'
  | 'stocks'
  | 'vault'
  | 'finance'
  | 'logs'
  | 'irc'
  | 'achievements'
  | 'investigation'
  | 'intel'
  | 'notifications'
  | 'music';

export interface WindowState {
  id: string;
  title: string;
  app: AppType;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  minimized: boolean;
}

/**
 * A remembered window geometry, kept per app so reopening an app restores the
 * size and position you left it at rather than snapping back to the default.
 */
export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Faction = 'helix' | 'vance' | 'independent' | 'neutral';

export type MissionType =
  | 'steal_file'
  | 'delete_record'
  | 'plant_evidence'
  | 'bank_transfer'
  | 'sabotage'
  | 'trace_hacker'
  | 'phish'
  | 'lan_infil'
  | 'trace_transfer'
  // Identity-record edits on the global-database registries (#169).
  | 'clear_record'
  | 'boost_transcript'
  | 'mark_deceased'
  | 'resurrect'
  // The anti-tollbooth flagship: frame an innocent (#171).
  | 'frame_user';

export interface Mission {
  id: string;
  title: string;
  employer: string;
  description: string;
  targetServerId: string;
  type: MissionType;
  reward: number;
  reputationGain: number;
  securityLevel: SecurityLevel;
  deadline: number | null;
  completed: boolean;
  failed: boolean;
  accepted: boolean;
  faction: Faction;
  /** Hack done, employer wants the file by email. Not yet paid. */
  awaitingDelivery?: boolean;
  /** Wrong-payload attempts so far — caps the rep-bleed loop. */
  deliveryAttempts?: number;
  /** Investigation thread this contract belongs to (set when spawned from a
   *  followed lead) — completing it continues the chain. See LeadEngine. */
  threadId?: string;
  /** 1-based position of this contract within its thread. */
  leadStep?: number;
  /** The thread's through-line subject, carried so procgen chains stay on-topic. */
  leadSubject?: string;
  /**
   * Data-as-key: this contract is fulfilled by delivering ONE specific stolen
   * file (the key), named explicitly rather than derived. Set by a lead that
   * points at the exact file the next job needs. When present, delivery
   * validates against this instead of the deterministic wanted-file pick.
   */
  requiredKey?: { serverId: string; fileName: string };
  /**
   * Negotiation (Uplink's Contact screen): reputation buys better terms before
   * you accept. `maxpayment` is the ceiling a "more money" negotiation can reach;
   * `upfrontPaid` is credited immediately when an up-front term lands and is
   * subtracted from the completion payout so it's never double-paid;
   * `negotiated` locks a contract to one negotiation.
   */
  maxpayment?: number;
  upfrontPaid?: number;
  negotiated?: boolean;
  /**
   * Which of the three pre-acceptance questions have been put to the contact
   * (Uplink's `whysomuchmoney` / `howsecure` / `whoisthetarget`). Persisted so
   * the answers don't re-roll on reload and the UI can show what you already
   * know. Asking is free; standing decides how straight the answer is.
   * See `engine/BriefingEngine`.
   */
  asked?: string[];
  /**
   * Uplink's `Mission::npcpriority` — a contract other operators grab first. Set
   * by the generator on the jobs that are worth racing for. It **biases** rival
   * assignment rather than guaranteeing it, and changes nothing about payout,
   * reputation or availability: it is information about the market, so a player
   * can decide whether to race BEFORE entering the race.
   */
  contested?: boolean;
  /**
   * Present iff this listing is a **bounty on the player** — posted by a host
   * that noticed their footprints (Uplink's `ComputerHacked` → trace-hacker
   * contract). Carried on `Mission` rather than in a parallel structure so the
   * board, its filters and its persistence all keep working and the "not yours"
   * treatment is one branch. Such a contract can never be accepted.
   * See `engine/BountyEngine`.
   */
  bounty?: {
    /** The host that reported you. Scrubbing/falsifying its logs is counterplay. */
    reportedById: string;
    /** The footprint this rests on — the evidence, and the dedupe key. */
    evidenceLogId: string;
    /** Tick an operator accepts it. Before then the player can still act cheaply. */
    pickupAtTick: number;
    postedAtTick: number;
    /** Intrusion severity 0..1 this was priced from. */
    severity: number;
    /** Credits to take it off the board (reward × markup). */
    buyoutCost: number;
    /** Handle of the operator who took it, once taken. */
    takenBy?: string;
    /** Set when the evidence was falsified — it resolves against a decoy. */
    divertedTo?: string;
  };
  /**
   * trace_transfer: follow a named payer's back-dated transfer to whoever
   * received it. Completion delivers a record belonging to `receiverId` (the
   * identity graph's transaction history makes it a real, walkable trail). Set
   * by MissionEngine.generateTraceTransfer.
   */
  traceTarget?: { receiverId: string; receiverName: string; payerName: string };
  /**
   * Record-edit verbs (#169): the exact identity-graph edit that fulfils this
   * contract, applied on the matching registry host. `field` is a `<kind>.<field>`
   * overlay path (e.g. `criminal.cleared`, `academic.degreeClass`). Completion is
   * immediate once the edit lands on the named subject.
   */
  recordEdit?: {
    identityId: string;
    subjectName: string;
    registryServerId: string;
    field: string;
    value: string | number;
  };
  /**
   * frame_user (#171): the two-key frame. Complete only when BOTH land — a
   * conviction (`charge`) planted on the innocent's criminal record, AND a
   * falsified log on `crimeServerId` whose source is retargeted to `decoyIp`
   * (via LogForge). Validated against live world state — wrong crime / wrong
   * party fails. See gameStore.tryCompleteFrame.
   */
  frameTarget?: {
    identityId: string;
    subjectName: string;
    crimeServerId: string;
    charge: string;
    decoyIp: string;
  };
}

export interface StockTicker {
  companyId: string;
  name: string;
  ticker: string;
  price: number;
  change: number;
  sharesOwned: number;
  /** Open short position size (0 / undefined = none). */
  shortShares?: number;
  /** Volume-weighted price the short was opened at. */
  shortBasis?: number;
  /**
   * Rolling price trail, oldest → newest, capped at PRICE_HISTORY_MAX. Drives
   * the sparkline in the Market Terminal — a table of bare numbers gives the
   * player no way to see a trend, which is the entire point of shorting a
   * company before you hack it.
   */
  history?: number[];
}

export interface NewsItem {
  id: string;
  timestamp: number;
  headline: string;
  relatedCompany: string | null;
  playerCaused: boolean;
}

export interface MailItem {
  id: string;
  from: string;
  subject: string;
  body: string;
  timestamp: number;
  read: boolean;
  faction: Faction;
  archived?: boolean;
  /** Employer is waiting for a vault asset to be attached + sent back. */
  expectsDelivery?: boolean;
  /** Mission this mail relates to (request, payment, rejection). */
  missionId?: string;
  /** Player-composed reply lives in SENT. */
  outgoing?: boolean;
  /** Recipient handle, for outgoing mail display. */
  to?: string;
  /** Asset id attached to an outgoing reply. */
  attachmentAssetId?: string;
  /** Snapshot of filename — kept after asset is deleted/sold. */
  attachmentFilename?: string;
  /**
   * A music release attached by the sender. Saved to the collection when the
   * player OPENS the mail, not when it lands — so reading your inbox is what
   * gets you the track, and the attachment line in the body is honest.
   */
  attachmentTrackId?: string;
  /**
   * The PHANTOM DEBUG BOARD rides along on this mail. Installed when the player
   * OPENS it, never when it lands — the body says the hardware installs on
   * open, so it had better.
   */
  attachmentBoard?: boolean;
  /** Set on the employer request mail once the correct payload was delivered. */
  delivered?: boolean;
}
