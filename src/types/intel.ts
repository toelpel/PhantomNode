import type {
  AcademicRecord,
  CivilRecord,
  CriminalRecord,
  FinancialRecord,
  Identity,
  RecordKind,
} from './identity';

/**
 * Captured Intel — the player's memory of what they've *seen*.
 *
 * We persist the KEYS of what was observed, never a copy of the identity graph
 * (which regenerates deterministically from the world seed). A dossier is
 * re-derived live from `IdentityEngine` at render, so it reflects the current
 * world including the player's own record edits — same discipline as the
 * record-mutation overlay and the world seed.
 */
export interface CapturedRecord {
  identityId: string;
  kind: RecordKind;
  /** The host the record was read on — remembered so the dossier can say where. */
  serverId: string;
  /** Game-tick it was first seen (for ordering; a re-read never overwrites it). */
  tick: number;
}

/** A person assembled from the records the player has actually read. */
export interface IntelDossier {
  identity: Identity;
  civil?: CivilRecord;
  criminal?: CriminalRecord;
  academic?: AcademicRecord;
  financial?: FinancialRecord;
  /** Which record kinds have been seen — the dossier shows only these. */
  seenKinds: RecordKind[];
  /** Distinct hosts the records were read on. */
  hosts: string[];
  /** Earliest tick any of this person's records was seen. */
  firstSeen: number;
}
