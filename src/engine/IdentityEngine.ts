import type {
  Identity,
  CivilRecord,
  CriminalRecord,
  AcademicRecord,
  FinancialRecord,
  Conviction,
  Qualification,
  MaritalStatus,
  PersonalStatus,
  DegreeClass,
  Population,
  IdentityWorldConfig,
  RecordMutation,
  RecordKind,
  TelecomRecord,
  LocationPing,
} from '../types/identity';
import { mulberry32, hashString, shortToken } from './rng';
import { NPC_HANDLES } from '../data/npc';

/**
 * The identity graph generator — pure, seeded, deterministic.
 *
 * Uplink's depth came from one data-model choice: a person is not an object, it
 * is a name that indexes rows across four separate hackable databases, every
 * field derived from a few hidden stats so the whole dossier hangs together. We
 * take the same choice without giving up "save the seed, not the output": the
 * population regenerates identically from the world seed, and player edits ride
 * on a sparse overlay applied afterwards (slice 4).
 *
 * This module is a pure generator — no store or React coupling. Slice 2 wraps it
 * in a snapshot/setter so the stores can reach it acyclically (the FileSystem /
 * worldSeed pattern), and draws server owners from the population it builds.
 */

const BASE_YEAR = 2026;

/** Default population when a caller doesn't scale it to the world (slice 2). */
export const DEFAULT_POPULATION = 48;

/** ~1 in 7 identities is a rival operator, who carries computer-crime priors. */
const AGENT_FRACTION = 1 / 7;

const FIRST_NAMES = [
  'Adisa', 'Briar', 'Caro', 'Demir', 'Elin', 'Fen', 'Gwen', 'Hadi',
  'Ines', 'Jana', 'Kai', 'Linh', 'Mara', 'Nori', 'Oren', 'Pia',
  'Quin', 'Rana', 'Soren', 'Tao', 'Uma', 'Vero', 'Wren', 'Xan',
  'Yara', 'Zane', 'Anouk', 'Bodhi', 'Cira', 'Dov',
];
const LAST_NAMES = [
  'Vance', 'Helix', 'Korr', 'Lindgren', 'Okoro', 'Stein', 'Petrov',
  'Aalto', 'Chen', 'Dimas', 'Bellamy', 'Mwangi', 'Saito', 'Bonpartu',
  'Novak', 'Ibarra', 'Haas', 'Renko', 'Osei', 'Falk', 'Marsh', 'Cortez',
  'Yoon', 'Bauer', 'Nasser', 'Voss', 'Reyes', 'Kane', 'Sato', 'Dubois',
];

const STREET_CRIMES = [
  'Petty theft', 'Fraud', 'Assault', 'Burglary', 'Reckless driving',
  'Tax evasion', 'Vandalism', 'Possession',
];
const COMPUTER_CRIMES = [
  'Unauthorised systems access', 'High-tech fraud', 'Willful destruction of data',
  'Identity theft', 'Wire fraud', 'Data exfiltration',
];
const STUDY_FIELDS = [
  'Computer Science', 'Electrical Engineering', 'Biotechnology', 'Mathematics',
  'Cryptography', 'Economics', 'Chemistry', 'Physics', 'Law',
];

type Rng = () => number;

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

/** Sum of two uniforms → a gentle triangular bell in [0,1]. */
function bell(rng: Rng): number {
  return (rng() + rng()) / 2;
}

// ── Derivation ───────────────────────────────────────────────────────────────
// Records derive from an identity's hidden stats. Everything that a consistency
// check or the query DSL leans on (academic class from aptitude, deceased flag)
// is a pure function of the stats, with no extra rng noise, so monotonic
// invariants hold strictly.

/** 1 = 1st (best) .. 4 = 3rd. Numbered so the query DSL can compare classes. */
function degreeClassValue(aptitude: number): 1 | 2 | 3 | 4 {
  if (aptitude >= 85) return 1;
  if (aptitude >= 70) return 2;
  if (aptitude >= 60) return 3;
  return 4;
}

const CLASS_LABEL: Record<1 | 2 | 3 | 4, DegreeClass> = {
  1: '1st',
  2: '2:1',
  3: '2:2',
  4: '3rd',
};

/** A per-identity rng, stable across calls — records are deterministic. */
function idRng(identity: Identity): Rng {
  return mulberry32(hashString(identity.id));
}

function deriveCivil(identity: Identity): CivilRecord {
  const rng = idRng(identity);
  const deceased = rng() < 0.05;
  const marital: MaritalStatus =
    identity.age < 25
      ? 'single'
      : pick(rng, ['single', 'married', 'married', 'divorced', 'widowed']);
  let status: PersonalStatus;
  if (deceased) status = 'deceased';
  else if (identity.age < 22) status = 'student';
  else if (identity.age >= 65) status = 'retired';
  else status = rng() < 0.85 ? 'employed' : 'unemployed';
  const ssn = `${Math.floor(rng() * 900 + 100)}-${Math.floor(rng() * 90 + 10)}-${Math.floor(
    rng() * 9000 + 1000,
  )}`;
  const birthYear = BASE_YEAR - identity.age;
  const month = String(Math.floor(rng() * 12) + 1).padStart(2, '0');
  const day = String(Math.floor(rng() * 28) + 1).padStart(2, '0');
  return {
    identityId: identity.id,
    ssn,
    dob: `${birthYear}-${month}-${day}`,
    marital,
    status,
    deceased,
  };
}

function deriveCriminal(identity: Identity): CriminalRecord {
  const rng = idRng(identity);
  const convictions: Conviction[] = [];
  if (identity.isAgent) {
    // Rivals carry computer-crime priors scaling with how notorious they are
    // (a per-agent roll standing in for their standing until rating exists).
    const notoriety = rng();
    const count = Math.floor(notoriety * 4);
    for (let i = 0; i < count; i++) {
      convictions.push({
        charge: pick(rng, COMPUTER_CRIMES),
        year: BASE_YEAR - Math.floor(rng() * Math.min(identity.age - 16, 15)),
      });
    }
  } else if (rng() < 0.35) {
    // Ordinary people: count scales with age.
    const count = 1 + Math.floor(rng() * (identity.age / 15 + 1));
    for (let i = 0; i < count; i++) {
      convictions.push({
        charge: pick(rng, STREET_CRIMES),
        year: BASE_YEAR - Math.floor(rng() * Math.min(identity.age - 16, 20)),
      });
    }
  }
  return { identityId: identity.id, convictions };
}

function deriveAcademic(identity: Identity): AcademicRecord {
  const rng = idRng(identity);
  const hasDegree = identity.age >= 21 && identity.aptitude > 50;
  const classVal = degreeClassValue(identity.aptitude);
  const degreeClass = hasDegree ? CLASS_LABEL[classVal] : null;
  const qualifications: Qualification[] = [];
  if (hasDegree) {
    qualifications.push({
      field: pick(rng, STUDY_FIELDS),
      grade: CLASS_LABEL[classVal],
      year: BASE_YEAR - Math.max(0, identity.age - 22),
    });
    // Higher aptitude → more postgraduate qualifications.
    const extra = Math.floor(identity.aptitude / 30);
    for (let i = 0; i < extra; i++) {
      qualifications.push({
        field: pick(rng, STUDY_FIELDS),
        grade: rng() < 0.5 ? CLASS_LABEL[classVal] : 'Pass',
        year: BASE_YEAR - Math.max(0, identity.age - 24) + i,
      });
    }
  }
  return { identityId: identity.id, hasDegree, degreeClass, qualifications };
}

/** Cities a subscriber's number registers in / travels between. */
const CITIES = [
  'Zurich', 'Berlin', 'Lisbon', 'Tallinn', 'Reykjavik', 'Valletta',
  'Nicosia', 'Riga', 'Sofia', 'Ljubljana', 'Porto', 'Gdansk',
  'Bergen', 'Cluj', 'Thessaloniki', 'Bratislava',
];

/**
 * Telecom record — a carrier's view of a subscriber: number, home city, and a
 * movement trail. Derived from the identity (seeded on its id) so it is coherent
 * and reproduces from the seed, exactly like the financial history. A wealthier /
 * younger subscriber travels a little more; most pings are home.
 */
function deriveTelecom(identity: Identity): TelecomRecord {
  const rng = mulberry32(hashString(`${identity.id}:telecom`));
  const cc = 30 + Math.floor(rng() * 60);
  const number = `+${cc} ${100 + Math.floor(rng() * 900)} ${1000 + Math.floor(rng() * 9000)}`;
  const homeCity = pick(rng, CITIES);
  const travelBias = 0.22 + (identity.wealth / 100) * 0.28; // 0.22..0.5
  const pings = 4 + Math.floor(rng() * 5); // 4..8
  const trail: LocationPing[] = [];
  for (let t = 0; t < pings; t++) {
    const away = rng() < travelBias;
    trail.push({ place: away ? pick(rng, CITIES) : homeCity, tick: t });
  }
  return { identityId: identity.id, number, homeCity, trail };
}

function deriveFinancialBase(
  identity: Identity,
  bankServerIds: string[],
): FinancialRecord {
  const rng = idRng(identity);
  const balance = Math.round((identity.wealth / 100) * 480_000 + rng() * 4_000);
  const loan =
    identity.wealth < 40 ? Math.round((40 - identity.wealth) * 1_200 + rng() * 5_000) : 0;
  const bankServerId = bankServerIds.length
    ? bankServerIds[hashString(`${identity.id}:bank`) % bankServerIds.length]!
    : 'bank';
  return {
    identityId: identity.id,
    bankServerId,
    balance,
    loan,
    history: [],
  };
}

// ── The query DSL ────────────────────────────────────────────────────────────
// `field = value`, `field ! value` (not-equal), `field - N` (numeric ≥ N),
// `;`-joined conjunctions. `None` reads as 0 / empty. Numeric fields the missions
// lean on: convictions (count), degree (0/1), degreeClass (1..4), age, wealth,
// aptitude, deceased (0/1), isAgent (0/1). String field: status.

type Clause = { field: string; op: '=' | '!' | '-'; value: string };

function parseQuery(dsl: string): Clause[] {
  return dsl
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(\w+)\s*([=!-])\s*(.+)$/);
      if (!m) throw new Error(`bad query clause: "${part}"`);
      return { field: m[1]!, op: m[2] as Clause['op'], value: m[3]!.trim() };
    });
}

function fieldValue(
  field: string,
  identity: Identity,
  pop: Population,
): number | string {
  switch (field) {
    case 'age':
      return identity.age;
    case 'wealth':
      return identity.wealth;
    case 'aptitude':
      return identity.aptitude;
    case 'isAgent':
      return identity.isAgent ? 1 : 0;
    case 'convictions':
      return pop.criminal(identity.id)?.convictions.length ?? 0;
    case 'degree':
      return pop.academic(identity.id)?.hasDegree ? 1 : 0;
    case 'degreeClass': {
      const dc = pop.academic(identity.id)?.degreeClass;
      return dc ? { '1st': 1, '2:1': 2, '2:2': 3, '3rd': 4 }[dc] : 0;
    }
    case 'deceased':
      return pop.civil(identity.id)?.deceased ? 1 : 0;
    case 'status':
      return pop.civil(identity.id)?.status ?? '';
    default:
      throw new Error(`unknown query field: "${field}"`);
  }
}

function normValue(raw: string): number | string {
  if (raw === 'None') return 0;
  const n = Number(raw);
  return Number.isNaN(n) ? raw : n;
}

function matches(clause: Clause, identity: Identity, pop: Population): boolean {
  const actual = fieldValue(clause.field, identity, pop);
  const want = normValue(clause.value);
  switch (clause.op) {
    case '=':
      return actual === want;
    case '!':
      return actual !== want;
    case '-':
      // Numeric "at least N".
      return typeof actual === 'number' && typeof want === 'number' && actual >= want;
  }
}

// ── Generation ───────────────────────────────────────────────────────────────

function buildIdentity(rng: Rng, seed: number, index: number): Identity {
  const isAgent = rng() < AGENT_FRACTION;
  const name = `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`;
  const age = 16 + Math.floor(bell(rng) * 59); // 16..75, bell-weighted
  const aptitude = Math.round(bell(rng) * 100);
  const wealth = Math.round(bell(rng) * 100);
  const id = `id-${shortToken((seed >>> 0) ^ Math.imul(index + 1, 2654435761), 8)}`;
  const identity: Identity = { id, name, isAgent, aptitude, wealth, age };
  if (isAgent) identity.handle = pick(rng, NPC_HANDLES);
  return identity;
}

export const IdentityEngine = {
  DEFAULT_POPULATION,
  degreeClassValue,

  /** Build the whole population + its derived records for a world seed. */
  generate(seed: number, config: IdentityWorldConfig = {}): Population {
    const size = config.size ?? DEFAULT_POPULATION;
    const bankServerIds = config.bankServerIds ?? [];
    const rng = mulberry32((seed >>> 0) ^ 0x9e3779b9);

    const identities: Identity[] = [];
    for (let i = 0; i < size; i++) identities.push(buildIdentity(rng, seed, i));

    // Uniqueness guard: two identities colliding on id would corrupt the overlay
    // (slice 4). shortToken over (seed, index) is collision-free in practice, but
    // dedupe defensively so a collision can never silently share records.
    const byId = new Map<string, Identity>();
    for (const person of identities) if (!byId.has(person.id)) byId.set(person.id, person);

    const civil = new Map<string, CivilRecord>();
    const criminal = new Map<string, CriminalRecord>();
    const academic = new Map<string, AcademicRecord>();
    const financial = new Map<string, FinancialRecord>();
    const telecom = new Map<string, TelecomRecord>();
    for (const person of byId.values()) {
      civil.set(person.id, deriveCivil(person));
      criminal.set(person.id, deriveCriminal(person));
      academic.set(person.id, deriveAcademic(person));
      financial.set(person.id, deriveFinancialBase(person, bankServerIds));
      telecom.set(person.id, deriveTelecom(person));
    }

    // Back-dated transaction history: a deterministic sequence of transfers among
    // identities, each writing a paired TO/FROM so the money trail is real and
    // followable. Payers are weighted toward the wealthy. Built after the base
    // records so the histories reference real ids.
    const list = [...byId.values()];
    if (list.length >= 2) {
      const txRng = mulberry32((seed >>> 0) ^ 0x1b873593);
      const txCount = list.length * 2;
      for (let t = 0; t < txCount; t++) {
        const payer = list[Math.floor(txRng() * list.length)]!;
        let payee = list[Math.floor(txRng() * list.length)]!;
        if (payee.id === payer.id) payee = list[(list.indexOf(payer) + 1) % list.length]!;
        const amount = Math.round((payer.wealth / 100) * 90_000 + txRng() * 5_000 + 500);
        financial.get(payer.id)!.history.push({
          direction: 'to',
          counterpartyId: payee.id,
          amount,
          tick: t,
        });
        financial.get(payee.id)!.history.push({
          direction: 'from',
          counterpartyId: payer.id,
          amount,
          tick: t,
        });
      }
    }

    const pop: Population = {
      identities: list,
      byId,
      civil: (id) => civil.get(id),
      criminal: (id) => criminal.get(id),
      academic: (id) => academic.get(id),
      financial: (id) => financial.get(id),
      telecom: (id) => telecom.get(id),
      query: (dsl) => {
        const clauses = parseQuery(dsl);
        return list.filter((person) => clauses.every((c) => matches(c, person, pop)));
      },
    };
    return pop;
  },
};

// ── World snapshot ───────────────────────────────────────────────────────────
// The live population, pushed by `networkStore`. Published as a module snapshot
// with a setter — never imported into the stores that reach it — for the same
// acyclic reason `setWorldSeed`/`getUndiscoveredHooks` are: this engine is
// reached *by* the stores, and importing one back would close a cycle through
// gameStore. The population is built lazily and rebuilt only when the seed or the
// bank/size signature actually changes, so a caller can safely refresh it on
// every server-list change without re-rolling the world on every log write.

let liveSeed = 0;
let liveConfig: IdentityWorldConfig = {};
let basePop: Population | null = null;
let livePop: Population | null = null;
let overlay: RecordMutation = {};
let liveSig = '';

function worldSig(seed: number, config: IdentityWorldConfig): string {
  return `${seed >>> 0}|${config.size ?? ''}|${(config.bankServerIds ?? []).join(',')}`;
}

/** Adopt (or refresh) the live identity world. No-op if nothing changed. */
export function setIdentityWorld(seed: number, config: IdentityWorldConfig = {}): void {
  const sig = worldSig(seed, config);
  if (sig === liveSig && basePop) return;
  liveSig = sig;
  liveSeed = seed;
  liveConfig = config;
  // Rebuilt lazily on next read — a reseed drops the old world entirely.
  basePop = null;
  livePop = null;
}

/**
 * Adopt the sparse-mutation overlay (slice 4) — player edits that ride on top of
 * the seed-regenerated world so a record change sticks without ever mutating the
 * seed output. Invalidates only the overlay-applied view; the base population is
 * reused (a reseed is what drops the base).
 */
export function setRecordMutations(next: RecordMutation): void {
  overlay = next ?? {};
  livePop = null;
}

/** The live, overlay-applied population, built lazily from the adopted world. */
export function getPopulation(): Population {
  if (!basePop) basePop = IdentityEngine.generate(liveSeed, liveConfig);
  if (!livePop) livePop = applyOverlay(basePop, overlay);
  return livePop;
}

/**
 * The subscriber a PULL LOCATION on a given telecom host surfaces — the carrier's
 * "person of interest" for that host. Deterministic per host id so pulling the
 * same carrier always yields the same subject (capture is idempotent anyway).
 * Undefined only if the population is empty.
 */
export function telecomSubjectForHost(hostId: string): Identity | undefined {
  const pop = getPopulation();
  if (pop.identities.length === 0) return undefined;
  const idx = hashString(`${hostId}:telecom-subject`) % pop.identities.length;
  return pop.identities[idx];
}

// ── Overlay appliers ─────────────────────────────────────────────────────────
// Edits are keyed `<kind>.<field>` under an identity id. Each applier clones the
// derived record and lays the matching edits on top; unknown fields are ignored.
// Arrays are replaced, never mutated, so the base record is never touched.

function editsFor(id: string, kind: RecordKind): Record<string, string | number> {
  const e = overlay[id];
  if (!e) return {};
  const out: Record<string, string | number> = {};
  const prefix = kind + '.';
  for (const [k, v] of Object.entries(e)) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
  return out;
}

function mutCivil(rec: CivilRecord | undefined, id: string): CivilRecord | undefined {
  if (!rec) return rec;
  const edits = editsFor(id, 'civil');
  if (Object.keys(edits).length === 0) return rec;
  const clone = { ...rec };
  if ('deceased' in edits) {
    clone.deceased = !!edits.deceased;
    if (clone.deceased) clone.status = 'deceased';
  }
  if ('status' in edits) {
    clone.status = edits.status as PersonalStatus;
    clone.deceased = edits.status === 'deceased';
  }
  if ('marital' in edits) clone.marital = edits.marital as MaritalStatus;
  return clone;
}

function mutCriminal(rec: CriminalRecord | undefined, id: string): CriminalRecord | undefined {
  if (!rec) return rec;
  const edits = editsFor(id, 'criminal');
  if (Object.keys(edits).length === 0) return rec;
  const clone: CriminalRecord = { ...rec, convictions: [...rec.convictions] };
  if (edits.cleared) clone.convictions = [];
  if (typeof edits.addCharge === 'string') {
    clone.convictions = [...clone.convictions, { charge: edits.addCharge, year: BASE_YEAR }];
  }
  return clone;
}

function mutAcademic(rec: AcademicRecord | undefined, id: string): AcademicRecord | undefined {
  if (!rec) return rec;
  const edits = editsFor(id, 'academic');
  if (Object.keys(edits).length === 0) return rec;
  const clone = { ...rec };
  if ('degreeClass' in edits) {
    clone.degreeClass = (edits.degreeClass as DegreeClass) || null;
    clone.hasDegree = !!edits.degreeClass;
  }
  if ('hasDegree' in edits) clone.hasDegree = !!edits.hasDegree;
  return clone;
}

function mutFinancial(rec: FinancialRecord | undefined, id: string): FinancialRecord | undefined {
  if (!rec) return rec;
  const edits = editsFor(id, 'financial');
  if (Object.keys(edits).length === 0) return rec;
  const clone = { ...rec };
  if ('balance' in edits) clone.balance = Number(edits.balance);
  if ('loan' in edits) clone.loan = Number(edits.loan);
  return clone;
}

function applyOverlay(base: Population, o: RecordMutation): Population {
  if (Object.keys(o).length === 0) return base; // no edits → the base as-is
  const wrapped: Population = {
    identities: base.identities,
    byId: base.byId,
    civil: (id) => mutCivil(base.civil(id), id),
    criminal: (id) => mutCriminal(base.criminal(id), id),
    academic: (id) => mutAcademic(base.academic(id), id),
    financial: (id) => mutFinancial(base.financial(id), id),
    // Telecom records aren't editable via the overlay — pass through the base.
    telecom: (id) => base.telecom(id),
    query: (dsl) => {
      const clauses = parseQuery(dsl);
      return base.identities.filter((person) =>
        clauses.every((c) => matches(c, person, wrapped)),
      );
    },
  };
  return wrapped;
}

/**
 * The identity that administers a given host — the "person" behind the server,
 * deterministic per (serverId, seed). The org label stays on `server.owner`
 * (lore-named, read by news/loot/UI); this is the real, lookup-able human whose
 * records thread across the databases. Callers fall back to `server.owner` when
 * the population is empty (pre-identity-graph state).
 */
export function ownerIdentityFor(serverId: string): Identity | undefined {
  const pop = getPopulation();
  if (pop.identities.length === 0) return undefined;
  return pop.identities[hashString(`${serverId}:owner`) % pop.identities.length];
}
