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
  /** Set once the exploit has been built and banked — the image is used up. */
  spent?: boolean;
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
