import type { MissionType } from './game';

export type AssetKind =
  | 'file'
  | 'record_wipe'
  | 'evidence'
  | 'transfer'
  | 'sabotage'
  | 'trace';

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
  /** Already delivered via mail reply — can't be resold or re-sent. */
  delivered?: boolean;
}
