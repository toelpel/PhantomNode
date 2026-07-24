/**
 * The Cold Approach — offline enumeration of a captured system image.
 *
 * The expert path onto a target. You pull an image of the host from a distance
 * and take it apart with no clock running: the trace does not exist here. The
 * reward is an ordinary `Credential` (types/phishing) that pre-solves that
 * server's auth phase, so this layer adds a door and changes nothing about the
 * break-in itself.
 *
 * Everything below is *generated* from the world seed, never authored. What the
 * player memorises across playthroughs is the flaw vocabulary — which is the
 * actual skill being depicted — not any particular answer.
 */

/**
 * A flaw primitive. Each is a real misconfiguration class, and each plants an
 * artifact in the image that yields one fact when read.
 *
 * The library is expected to grow; nothing outside `ColdEngine` may switch on
 * a specific member, and no test asserts the current contents.
 */
export type FlawKind =
  | 'exposed_vcs'
  | 'env_file'
  | 'backup_leak'
  | 'history_leak'
  | 'key_in_config'
  | 'verbose_error'
  | 'world_writable_job'
  | 'suid_binary'
  | 'stale_authorized_key'
  | 'debug_port'
  | 'mount_leak'
  | 'cred_reuse';

/** What sort of thing a link hands you. Drives how the next artifact reads. */
export type FactKind = 'user' | 'host' | 'path' | 'key' | 'secret';

/**
 * What a finished exploit is worth — decided by the flaw the chain ENDS on, not
 * by how hard the target is. One image opens exactly one door:
 *   auth  — a login. Pre-solves the password phase (the part-1 reward).
 *   proxy — a perimeter foldout. Pre-decodes ProxyBreaker positions (#145).
 *   file  — the target document's name, so the live hack skips the
 *           read-the-files-under-trace search (#146).
 * The flaw→kind mapping lives in `ColdEngine`; nothing else switches on it.
 */
export type PayoutKind = 'auth' | 'proxy' | 'file';

/**
 * One step of the chain.
 *
 * The player finds link `n` by searching the image for `needle` — the token
 * link `n-1` handed them. Reading the artifact at `path` yields `fact`, which
 * contains `yields`: the needle for link `n+1`. The first link has no needle
 * (it is reachable from the surface: a service banner, a process, a plain
 * listing); the last yields no token, because its fact *is* the credential.
 */
export interface ColdLink {
  id: string;
  flaw: FlawKind;
  /** Where the evidence sits. */
  path: string;
  /** The verb that yields it — a binary needs `strings`, not `cat`. */
  verb: 'cat' | 'strings';
  /** Token that finds this artifact. Empty on the first link. */
  needle: string;
  /** Token this artifact hands on. Empty on the last link. */
  yields: string;
  yieldKind: FactKind;
  /** One line, shown in the evidence list once read. */
  fact: string;
  /** Short name for the evidence list. */
  label: string;
}

export interface ImageFile {
  path: string;
  owner: string;
  /** Unix-ish mode string, e.g. `rw-r--r--`. Cosmetic except where a flaw
   *  depends on it being readable/writable — then the mode *is* the tell. */
  mode: string;
  sizeKb: number;
  contents: string;
  /** `cat` returns junk; the readable parts come out of `strings`. */
  binary?: boolean;
}

export interface ImageService {
  port: number;
  proto: 'tcp' | 'udp';
  name: string;
  version: string;
  banner: string;
}

export interface ImageProc {
  pid: number;
  user: string;
  cmd: string;
}

export interface ImageUser {
  name: string;
  uid: number;
  shell: string;
  home: string;
  note?: string;
}

/**
 * A captured host. Regenerated from (server id, world seed) on demand — the
 * save stores the player's *progress* against it, never the image itself
 * (§10: save the seed, not the output).
 */
export interface SystemImage {
  serverId: string;
  hostname: string;
  os: string;
  kernel: string;
  users: ImageUser[];
  services: ImageService[];
  procs: ImageProc[];
  files: ImageFile[];
  chain: ColdLink[];
  /**
   * How many chain links this capture actually reconstructed — a contiguous
   * prefix from link 0. On a full capture (or the raw ground-truth image) this
   * equals `chain.length`; a partial capture reconstructs fewer, and the files
   * of the links beyond it are absent so they cannot be read offline. The
   * `chain` array stays full so the reward still tiers against the whole thing.
   */
  capturedDepth?: number;
  /**
   * What a finished exploit of this chain opens — derived from the terminal
   * flaw. Recomputable from the chain (which regenerates from the seed), so it
   * is never persisted; carried here so the shell and browser can read it
   * without re-deriving.
   */
  payoutKind: PayoutKind;
}

/**
 * The player's standing against one image. This is what persists.
 */
export interface ColdImage {
  serverId: string;
  acquiredTick: number;
  /** Ids of chain links whose evidence has been read, in the order found. */
  found: string[];
  /** Accumulated enumeration noise. Loud work burns the image. */
  noise: number;
  /** Files pulled so far. Each read costs more than the last — see
   *  `ColdEngine.readCost`. Absent on saves written before it existed. */
  reads?: number;
  /**
   * How complete this capture is, 0..1 — set from the `scanner` level when the
   * image was reconstructed. Decides how far down the chain can be read offline
   * (see `ColdEngine.capturedView`). Absent on pre-part-3 saves and on part-1
   * images, which were always full → treated as 1.
   */
  completeness?: number;
  /** Set once the exploit has been built and banked — the image is used up. */
  spent?: boolean;
}

/**
 * A banked non-login exploit — the `proxy` or `file` door. The `auth` door is
 * a `Credential` and lives with the others in `playerStore.credentials`; these
 * two are their own state. Perishable on the credential clock, one per server.
 */
export interface ColdPayout {
  serverId: string;
  kind: Exclude<PayoutKind, 'auth'>;
  /** 0..1 — how complete the chain was; scales how much the door opens. */
  quality: number;
  /** Kind-specific detail: the target file name for `file`; unused for `proxy`. */
  detail?: string;
  /** Game-tick the intel goes cold, on the same clock as a credential. */
  rotatesAtTick?: number;
}

/**
 * A reconstruction in progress. `[ ENUM ]` no longer hands over an image — it
 * starts one of these, and your rig assembles the picture over ticks (duration
 * set by the scanner). On completion it banks a `ColdImage` at `completeness`.
 * Persisted, so a queued job survives a reload.
 */
export interface ColdJob {
  serverId: string;
  startTick: number;
  doneTick: number;
  /** Completeness the finished capture will have, fixed by the scanner at
   *  start — a mid-job upgrade doesn't retro-improve a scrape already running. */
  completeness: number;
}

export type ColdTier = 'fail' | 'partial' | 'full';

export interface ColdOutcome {
  tier: ColdTier;
  /** 0..1 — credential quality, consumed by the auth phase exactly as a
   *  phished credential is. */
  quality: number;
  /** How far down the chain the player got, for the readout. */
  found: number;
  total: number;
}
