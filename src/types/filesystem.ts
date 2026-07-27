import type { AssetKind } from './loot';
import type { RecordKind } from './identity';

/**
 * A file that lives on a server. Unlike the old model — where LootForge
 * invented a random filename at grab-time — a server's file table is
 * *deterministic*: generated once from a seed derived from the server id, so
 * the same box always shows the same files (and the same file you `cat` is the
 * one you `download`). See {@link FileSystemEngine}.
 */
export interface ServerFile {
  /** Full name incl. extension, e.g. `account_balance_4821.db`. */
  name: string;
  /** Size in KB. Drives bandwidth-gated exfil (#156): a bigger file takes more
   *  ticks to pull and the trace climbs the whole way, so a fat haul on a slow
   *  modem is a real gamble. Also shown on the file row. */
  sizeKb: number;
  /**
   * What kind of asset this becomes when stolen. Almost always `file`; the
   * darknet occasionally holds `trace` dossiers etc. Used so the Vault renders
   * the right label/colour.
   */
  kind: AssetKind;
  /** Readable body — shown by `cat` and stored on the StolenAsset. */
  contents: string;
  /** Resale value on the broker desk if sold rather than delivered. */
  saleValue: number;
  /** A hidden reference (film / game / lore / hacker-culture). Rare. */
  isEasterEgg?: boolean;
  /**
   * The person/record this file is *about* — embedded in the contents footer,
   * not the filename. A steal_file contract names this subject, so the player
   * must `cat` files to find the one that matches. Absent on easter eggs.
   */
  subject?: string;
  /**
   * A demoscene music release. Downloading one unlocks it in `tracker.exe`
   * instead of forging loot: a track has no sale value, never enters the Vault
   * and can never satisfy a contract. It is the one thing in the world worth
   * taking that isn't worth money.
   */
  isTrack?: boolean;
  /** Catalogue id this release unlocks. Only set alongside `isTrack`. */
  trackId?: string;
  /**
   * A leaked full-disk dump of another host — the fuller alternative to a
   * scanner reconstruction. Grabbing it banks a `cold_dump` Vault asset that,
   * applied, gives a complete Cold Approach image of `dumpServerId`. Like a
   * track it carries no `subject`, so it can never be a contract's target file.
   */
  isColdDump?: boolean;
  /** Which host this is a dump of. Only set alongside `isColdDump`. */
  dumpServerId?: string;
  /**
   * A staff member's authentication CODE CARD — a key you carry rather than a
   * secret you learn. Grabbing it banks a `code_card` Vault asset. Like a track
   * and a dump it carries no `subject`, so it can never be a contract's wanted
   * file. See `engine/CardEngine`.
   */
  isCodeCard?: boolean;
  /** Whose card it is (identity id + display name), and how much survived. */
  cardIdentityId?: string;
  cardOwnerName?: string;
  cardCoverage?: number;
  /**
   * A person's record surfaced on a global-database / bank host. Carries the
   * identity it belongs to and which record kind it renders, so the same person
   * is reachable across the databases. Deliberately has no `subject`, so it can
   * never be a steal_file contract's target file (M1 is unchanged).
   */
  identityId?: string;
  /** Which record kind this file renders. Only set alongside `identityId`. */
  recordKind?: RecordKind;
}
