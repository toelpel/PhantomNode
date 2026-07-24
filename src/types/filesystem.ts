import type { AssetKind } from './loot';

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
  /** Display size in KB — purely cosmetic. */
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
}
