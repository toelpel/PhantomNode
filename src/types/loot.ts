import type { MissionType } from './game';

export type AssetKind =
  | 'file'
  | 'record_wipe'
  | 'evidence'
  | 'transfer'
  | 'sabotage'
  | 'trace'
  | 'cold_dump'
  | 'code_card';

export interface StolenAsset {
  id: string;
  kind: AssetKind;
  filename: string;
  sourceServerId: string;
  sourceServerName: string;
  acquiredTick: number;
  /** Procgen content body — the reason you came here. */
  contents: string;
  /** Resale value on the darknet broker (sells once). */
  saleValue: number;
  sold: boolean;
  fromMissionType: MissionType | null;
  /** Which contract this was stolen *for*. Used to validate email delivery. */
  forMissionId?: string | null;
  /**
   * The exact filename this asset was pulled from (set by LootForge.fromFile).
   * steal_file delivery validates this against the contract's wanted file, so
   * grabbing the wrong document off the right host no longer counts.
   */
  sourceFileName?: string;
  /** Already delivered via mail reply — can't be resold or re-sent. */
  delivered?: boolean;
  /**
   * The identity this asset's record belongs to (set by LootForge.fromFile from
   * a record file's identityId). trace_transfer delivery validates the delivered
   * record against the contract's true receiver.
   */
  identityId?: string;
  /**
   * A re-grab of a file already exfiltrated from this host. The broker already
   * has the leak, so the market is flooded and it's worthless (saleValue 0).
   * Set by LootForge.fromFile when the caller flags a duplicate exfiltration.
   */
  flooded?: boolean;
  /**
   * Spent on its non-cash use (e.g. a map revealed a node, a credential file was
   * banked). Like `sold`/`delivered` it can't be reused or resold. See LootForge
   * .unlockFor + the Vault "Use" action.
   */
  used?: boolean;
  /** For a `cold_dump` asset: which host the leaked dump images. */
  dumpServerId?: string;
  /** For a `cold_dump` asset: that host's name, for the Vault card. */
  dumpServerName?: string;
  /**
   * For a `code_card` asset: whose card it is, and how much of it you got.
   * Coverage 1 is a clean steal of the whole card; a recovered photo or a damaged
   * file is partial, and each challenge is then a gamble on whether you cover the
   * cell it asks for. The card's CONTENTS are never stored — they derive from
   * (identity, world seed, cell). See `engine/CardEngine`.
   */
  cardOwnerName?: string;
  cardCoverage?: number;
}

/** What a stolen asset unlocks beyond cash — the "sell vs keep as key" choice. */
export type AssetUnlockKind = 'reveal' | 'credential' | 'key';

export interface AssetUnlock {
  kind: AssetUnlockKind;
  /** The server this asset reveals (reveal) or pre-solves auth on (credential). */
  targetId?: string;
}
