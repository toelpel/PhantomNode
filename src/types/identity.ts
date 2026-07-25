/**
 * The identity graph — the shared, queryable subject that threads a single
 * person across several hackable databases. A "person" is not one object: it is
 * an {@link Identity} (name + hidden stats) whose {@link CivilRecord},
 * {@link CriminalRecord}, {@link AcademicRecord} and {@link FinancialRecord} are
 * *derived* from those stats so every dossier is internally consistent, and each
 * kind lives on a different global-database server. See engine/IdentityEngine.
 */

export type MaritalStatus = 'single' | 'married' | 'divorced' | 'widowed';

export type PersonalStatus =
  | 'employed'
  | 'unemployed'
  | 'student'
  | 'retired'
  | 'deceased';

export type RecordKind = 'civil' | 'criminal' | 'academic' | 'financial' | 'telecom';

/** Degree classes, numbered 1 (best) .. 4 so the query DSL can compare them. */
export type DegreeClass = '1st' | '2:1' | '2:2' | '3rd';

export interface Identity {
  /** Stable per (worldSeed, index) — the overlay in slice 4 keys off this. */
  id: string;
  name: string;
  /** Rival-operator handle — only rival-agent identities carry one. */
  handle?: string;
  isAgent: boolean;
  // Hidden stats. Records derive from these, so the dossier is coherent: a
  // high-aptitude person has a coherently better transcript, and so on. Exposed
  // on the type for tests and consistency checks; treat as engine-internal.
  aptitude: number; // 0..100 → academic quality
  wealth: number; // 0..100 → financial standing
  age: number; // 16..75
}

export interface CivilRecord {
  identityId: string;
  ssn: string;
  dob: string;
  marital: MaritalStatus;
  status: PersonalStatus;
  deceased: boolean;
}

export interface Conviction {
  charge: string;
  year: number;
}

export interface CriminalRecord {
  identityId: string;
  convictions: Conviction[];
}

export interface Qualification {
  field: string;
  grade: DegreeClass | 'Pass';
  year: number;
}

export interface AcademicRecord {
  identityId: string;
  hasDegree: boolean;
  degreeClass: DegreeClass | null;
  qualifications: Qualification[];
}

export interface Transfer {
  direction: 'to' | 'from';
  counterpartyId: string;
  amount: number;
  /** Ordinal of a simulated pre-game transaction (older = smaller). */
  tick: number;
}

export interface FinancialRecord {
  identityId: string;
  bankServerId: string;
  balance: number;
  loan: number;
  history: Transfer[];
}

/** One location ping in a subscriber's movement trail. */
export interface LocationPing {
  place: string;
  /** Ordinal of a simulated ping (older = smaller), like {@link Transfer.tick}. */
  tick: number;
}

/**
 * Telecom / carrier record — what a mobile carrier knows about a subscriber: a
 * number, a home city, and a movement trail. The trail is the location-domain
 * counterpart to a {@link FinancialRecord}'s transfer history, derived from the
 * identity's stats so it is coherent and reproducible from the seed.
 */
export interface TelecomRecord {
  identityId: string;
  number: string;
  homeCity: string;
  trail: LocationPing[];
}

/**
 * Sparse overlay of player-caused record edits (slice 4). Keyed by identity id,
 * then by a `<kind>.<field>` path, so the seed-regenerated world can be replayed
 * with edits on top without ever mutating the seed output.
 */
export type RecordMutation = Record<string, Record<string, string | number>>;

/** A built population plus its derived-record accessors and the query DSL. */
export interface Population {
  identities: Identity[];
  byId: Map<string, Identity>;
  civil(id: string): CivilRecord | undefined;
  criminal(id: string): CriminalRecord | undefined;
  academic(id: string): AcademicRecord | undefined;
  financial(id: string): FinancialRecord | undefined;
  telecom(id: string): TelecomRecord | undefined;
  /** Resolve a record-query DSL string to the matching identities. */
  query(dsl: string): Identity[];
}

export interface IdentityWorldConfig {
  /** How many people to generate. Seed-scaled by the caller (slice 2). */
  size?: number;
  /** Bank servers financial records attach to. One synthetic bank if omitted. */
  bankServerIds?: string[];
}
