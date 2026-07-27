import { mulberry32, hashString } from './rng';

/**
 * The code card — a key that is an OBJECT you carry, not a secret you know.
 *
 * Every credential in the game is a secret you hold: phishing banks one, the Cold
 * Approach deduces one, both pre-solve an auth phase and then rotate cold. Uplink
 * had a second shape we had none of (`codecardscreen_interface.cpp`): a grid of
 * short codes belonging to *one named person*, where the host challenges a
 * different cell each time. The key is a **table you must have stolen from
 * somewhere else**, and it keeps working as long as you can answer whichever cell
 * is asked.
 *
 * That is a materially different fantasy from a password: not "I know the secret"
 * but "I am holding their hardware". So the risk moves from *getting in* to
 * *having stolen the right thing first* — and a partial capture is meaningfully
 * partial rather than binary.
 *
 * Contents are **seed-derived, never stored** (the standing "save the seed, not
 * the output" rule): a cell's code is generated on demand from
 * (identity, world seed, row, column), so the asset stays tiny and the same card
 * always reads the same. Pure: no store, no React, no `Math.random`.
 */

/** Rows are letters, columns are numbers — Uplink's card was 26 × 16. */
export const CARD_ROWS = 12;
export const CARD_COLS = 8;
/** Characters in one cell's code. */
export const CODE_LENGTH = 3;

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I/O/0/1 — read off a card

/** Organisations that issue staff authentication cards. */
const CARD_AUTH_TYPES = new Set(['corporate', 'government', 'bank', 'academic']);
/** Share of eligible hosts that use it. A minority, on purpose. */
export const CARD_AUTH_RATE = 22;

export interface CardCell {
  row: number;
  col: number;
}

/** Human label for a cell, e.g. `G7`. Rows are 1-indexed as letters. */
export function cellLabel(cell: CardCell): string {
  return `${String.fromCharCode(65 + (cell.row % 26))}${cell.col + 1}`;
}

export const CardEngine = {
  CARD_ROWS,
  CARD_COLS,
  CODE_LENGTH,

  /** Total cells on a card. */
  cellCount(): number {
    return CARD_ROWS * CARD_COLS;
  },

  /** Flat index of a cell, row-major. The coverage set is indexed by this. */
  indexOf(cell: CardCell): number {
    return cell.row * CARD_COLS + cell.col;
  },

  /** Is this a cell on the card at all? */
  isOnCard(cell: CardCell): boolean {
    return (
      Number.isInteger(cell.row) &&
      Number.isInteger(cell.col) &&
      cell.row >= 0 &&
      cell.row < CARD_ROWS &&
      cell.col >= 0 &&
      cell.col < CARD_COLS
    );
  },

  /**
   * The code printed in one cell. Stable per (identity, world seed, row, column)
   * and different if any of the four changes — so two people never share a card,
   * and a new world re-prints every card in it.
   */
  cellFor(identityId: string, worldSeed: number, cell: CardCell): string {
    const rng = mulberry32(
      hashString(`card:${identityId}:${worldSeed}:${cell.row}:${cell.col}`),
    );
    let out = '';
    for (let i = 0; i < CODE_LENGTH; i += 1) {
      out += ALPHABET[Math.floor(rng() * ALPHABET.length)]!;
    }
    return out;
  },

  /**
   * Which cells this capture actually covers, as a flat index set. Derived from
   * (identity, coverage) rather than stored, so a partial card's *holes* are
   * consistent — the same photograph is always missing the same corner.
   *
   * Coverage 1 covers everything; 0 covers nothing.
   */
  coveredIndices(identityId: string, coverage: number): Set<number> {
    const total = this.cellCount();
    const want = Math.round(clamp(coverage, 0, 1) * total);
    if (want >= total) return new Set(Array.from({ length: total }, (_, i) => i));
    const out = new Set<number>();
    if (want <= 0) return out;
    // Walk a seeded permutation and take the first `want` — deterministic, and
    // the holes cluster no worse than the shuffle does.
    const rng = mulberry32(hashString(`cardcover:${identityId}`));
    const order = Array.from({ length: total }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    for (let i = 0; i < want; i += 1) out.add(order[i]!);
    return out;
  },

  /** Can the holder read this cell? Coverage decides this and nothing else. */
  canRead(identityId: string, coverage: number, cell: CardCell): boolean {
    if (!this.isOnCard(cell)) return false;
    return this.coveredIndices(identityId, coverage).has(this.indexOf(cell));
  },

  /**
   * The cell a host challenges on attempt `n`. Varies per attempt so holding a
   * partial card is a real gamble each time rather than a one-off check.
   */
  challengeFor(serverId: string, attempt: number): CardCell {
    const h = hashString(`challenge:${serverId}:${attempt}`);
    return { row: h % CARD_ROWS, col: Math.floor(h / CARD_ROWS) % CARD_COLS };
  },

  /** Coverage as a percentage, for a readout. */
  coveragePct(coverage: number): number {
    return Math.round(clamp(coverage, 0, 1) * 100);
  },

  /** A complete card is one that covers every cell. */
  isComplete(coverage: number): boolean {
    return clamp(coverage, 0, 1) >= 1;
  },

  /**
   * Does this host authenticate by code card? Deterministic per (host, world
   * seed), and only on the kinds of organisation that would issue staff cards.
   *
   * Deliberately a minority of hosts: card auth is a reason to go and rob a
   * particular person's desk, and that only reads as an opportunity if most
   * targets don't do it.
   */
  usesCardAuth(server: { id: string; type: string; passwordStrength: number }, worldSeed: number): boolean {
    // A host with no auth layer at all has nothing to challenge with.
    if (server.passwordStrength <= 0) return false;
    if (!CARD_AUTH_TYPES.has(server.type)) return false;
    return hashString(`cardauth:${server.id}:${worldSeed}`) % 100 < CARD_AUTH_RATE;
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
