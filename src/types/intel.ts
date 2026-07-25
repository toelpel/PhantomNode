import type {
  AcademicRecord,
  CivilRecord,
  CriminalRecord,
  FinancialRecord,
  Identity,
  RecordKind,
  TelecomRecord,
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

/**
 * A discrete non-person fact the player learned — the Cold Approach login the
 * game used to discard, plus the internal hosts and tokens a flaw chain hands
 * over. Unlike a record dossier (re-derived live so your own edits show), a fact
 * is a *note you took*: it stores the value as learned. A login you deduced is a
 * historical fact, not a window onto the current world.
 */
export interface CapturedFact {
  serverId: string;
  serverName: string;
  kind: 'login' | 'host' | 'token';
  /** The flaw that yielded it (the readable label). */
  label: string;
  /** The learned value — `user : secret` for a login, the host/token otherwise. */
  value: string;
  tick: number;
}

/** A person assembled from the records the player has actually read. */
export interface IntelDossier {
  identity: Identity;
  civil?: CivilRecord;
  criminal?: CriminalRecord;
  academic?: AcademicRecord;
  financial?: FinancialRecord;
  telecom?: TelecomRecord;
  /** Which record kinds have been seen — the dossier shows only these. */
  seenKinds: RecordKind[];
  /** Distinct hosts the records were read on. */
  hosts: string[];
  /** Earliest tick any of this person's records was seen. */
  firstSeen: number;
}
