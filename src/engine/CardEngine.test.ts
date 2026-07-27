import { describe, it, expect } from 'vitest';
import {
  CardEngine,
  CARD_COLS,
  CARD_ROWS,
  CODE_LENGTH,
  cellLabel,
} from './CardEngine';
import { FileSystemEngine, setWorldSeed } from './FileSystemEngine';
import { WORLD_SERVERS } from '../data/servers';

const cell = (row: number, col: number) => ({ row, col });

describe('CardEngine.cellFor — seed-derived, never stored', () => {
  it('is stable for the same identity, seed and cell', () => {
    const a = CardEngine.cellFor('p-1', 7, cell(3, 4));
    const b = CardEngine.cellFor('p-1', 7, cell(3, 4));
    expect(a).toBe(b);
    expect(a).toHaveLength(CODE_LENGTH);
  });

  it('varies with the identity', () => {
    expect(CardEngine.cellFor('p-1', 7, cell(3, 4))).not.toBe(
      CardEngine.cellFor('p-2', 7, cell(3, 4)),
    );
  });

  it('varies with the world seed — a new world re-prints every card', () => {
    expect(CardEngine.cellFor('p-1', 7, cell(3, 4))).not.toBe(
      CardEngine.cellFor('p-1', 8, cell(3, 4)),
    );
  });

  it('varies with the row and the column', () => {
    const base = CardEngine.cellFor('p-1', 7, cell(3, 4));
    expect(CardEngine.cellFor('p-1', 7, cell(4, 4))).not.toBe(base);
    expect(CardEngine.cellFor('p-1', 7, cell(3, 5))).not.toBe(base);
  });

  it('prints codes that can actually be read off a card', () => {
    // No I/O/0/1 — the characters people misread.
    for (let r = 0; r < CARD_ROWS; r += 1) {
      for (let c = 0; c < CARD_COLS; c += 1) {
        expect(CardEngine.cellFor('p-1', 1, cell(r, c))).toMatch(/^[A-HJ-NP-Z2-9]+$/);
      }
    }
  });

  it('fills the grid with more than a handful of distinct codes', () => {
    const seen = new Set<string>();
    for (let r = 0; r < CARD_ROWS; r += 1) {
      for (let c = 0; c < CARD_COLS; c += 1) seen.add(CardEngine.cellFor('p-1', 1, cell(r, c)));
    }
    expect(seen.size).toBeGreaterThan(CardEngine.cellCount() * 0.8);
  });
});

describe('CardEngine — the grid', () => {
  it('knows what is on the card and what is not', () => {
    expect(CardEngine.isOnCard(cell(0, 0))).toBe(true);
    expect(CardEngine.isOnCard(cell(CARD_ROWS - 1, CARD_COLS - 1))).toBe(true);
    expect(CardEngine.isOnCard(cell(-1, 0))).toBe(false);
    expect(CardEngine.isOnCard(cell(0, CARD_COLS))).toBe(false);
    expect(CardEngine.isOnCard(cell(1.5, 0))).toBe(false);
  });

  it('indexes every cell uniquely', () => {
    const seen = new Set<number>();
    for (let r = 0; r < CARD_ROWS; r += 1) {
      for (let c = 0; c < CARD_COLS; c += 1) seen.add(CardEngine.indexOf(cell(r, c)));
    }
    expect(seen.size).toBe(CardEngine.cellCount());
  });

  it('labels cells the way a person would read them out', () => {
    expect(cellLabel(cell(0, 0))).toBe('A1');
    expect(cellLabel(cell(6, 6))).toBe('G7');
  });
});

describe('CardEngine — coverage decides readability, and nothing else', () => {
  it('a complete card reads every cell', () => {
    for (let r = 0; r < CARD_ROWS; r += 1) {
      for (let c = 0; c < CARD_COLS; c += 1) {
        expect(CardEngine.canRead('p-1', 1, cell(r, c))).toBe(true);
      }
    }
    expect(CardEngine.isComplete(1)).toBe(true);
  });

  it('an empty capture reads nothing', () => {
    expect(CardEngine.coveredIndices('p-1', 0).size).toBe(0);
    expect(CardEngine.canRead('p-1', 0, cell(0, 0))).toBe(false);
  });

  it('a partial capture covers about its fraction', () => {
    for (const coverage of [0.25, 0.5, 0.75]) {
      const got = CardEngine.coveredIndices('p-1', coverage).size / CardEngine.cellCount();
      expect(Math.abs(got - coverage)).toBeLessThan(0.02);
    }
  });

  it('a partial card answers about its coverage of the challenges it is asked', () => {
    // The property the gamble rests on: over many attempts, a 50% card answers
    // roughly half. Deterministic, so this is a fact about the engine and not a
    // flaky statistical test.
    for (const coverage of [0.25, 0.62, 1]) {
      let ok = 0;
      const n = 400;
      for (let attempt = 0; attempt < n; attempt += 1) {
        if (CardEngine.canRead('p-1', coverage, CardEngine.challengeFor('corp-b', attempt))) {
          ok += 1;
        }
      }
      expect(Math.abs(ok / n - coverage)).toBeLessThan(0.12);
    }
  });

  it('the same partial capture is always missing the same cells', () => {
    const a = [...CardEngine.coveredIndices('p-1', 0.5)].sort();
    const b = [...CardEngine.coveredIndices('p-1', 0.5)].sort();
    expect(a).toEqual(b);
  });

  it('two people’s partial cards have different holes', () => {
    const a = [...CardEngine.coveredIndices('p-1', 0.5)].join(',');
    const b = [...CardEngine.coveredIndices('p-2', 0.5)].join(',');
    expect(a).not.toBe(b);
  });

  it('coverage grows monotonically — more of the card is never less of it', () => {
    let prev = -1;
    for (const coverage of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      const n = CardEngine.coveredIndices('p-1', coverage).size;
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
  });

  it('clamps nonsense coverage rather than throwing', () => {
    expect(CardEngine.coveredIndices('p-1', -3).size).toBe(0);
    expect(CardEngine.coveredIndices('p-1', 9).size).toBe(CardEngine.cellCount());
    expect(CardEngine.coveragePct(-1)).toBe(0);
    expect(CardEngine.coveragePct(2)).toBe(100);
  });

  it('never reports a cell that is not on the card as readable', () => {
    expect(CardEngine.canRead('p-1', 1, cell(-1, 0))).toBe(false);
    expect(CardEngine.canRead('p-1', 1, cell(0, CARD_COLS + 4))).toBe(false);
  });
});

describe('CardEngine.challengeFor', () => {
  it('always asks for a cell that exists', () => {
    for (let n = 0; n < 200; n += 1) {
      expect(CardEngine.isOnCard(CardEngine.challengeFor('corp-b', n))).toBe(true);
    }
  });

  it('varies between attempts — a partial card gambles each time', () => {
    const seen = new Set(
      Array.from({ length: 40 }, (_, n) => cellLabel(CardEngine.challengeFor('corp-b', n))),
    );
    expect(seen.size).toBeGreaterThan(5);
  });

  it('is stable for the same host and attempt', () => {
    expect(CardEngine.challengeFor('corp-b', 3)).toEqual(
      CardEngine.challengeFor('corp-b', 3),
    );
  });

  it('differs between hosts', () => {
    const a = cellLabel(CardEngine.challengeFor('corp-b', 0));
    const b = cellLabel(CardEngine.challengeFor('bank-1', 0));
    const c = cellLabel(CardEngine.challengeFor('gov-x', 0));
    expect(new Set([a, b, c]).size).toBeGreaterThan(1);
  });
});

describe('code cards in the world', () => {
  it('drop on some hosts and not most, and never carry a subject', () => {
    setWorldSeed(4242);
    let cards = 0;
    for (const server of WORLD_SERVERS) {
      for (const f of FileSystemEngine.filesFor(server)) {
        if (!f.isCodeCard) continue;
        cards += 1;
        // Structurally excluded from the steal_file target pool, like a track.
        expect(f.subject).toBeUndefined();
        expect(f.cardIdentityId).toBeTruthy();
        expect(f.cardOwnerName).toBeTruthy();
        expect(f.cardCoverage).toBeGreaterThan(0);
        expect(f.cardCoverage).toBeLessThanOrEqual(1);
        expect(f.saleValue).toBe(0);
      }
    }
    expect(cards).toBeGreaterThan(0);
    expect(cards).toBeLessThan(WORLD_SERVERS.length);
  });

  it('is never the file a contract wants', () => {
    setWorldSeed(4242);
    for (const server of WORLD_SERVERS) {
      const wanted = FileSystemEngine.targetFileFor(server, 'm-any');
      if (!wanted) continue;
      expect(wanted.isCodeCard).toBeFalsy();
    }
  });
});

describe('CardEngine.usesCardAuth — who challenges by card', () => {
  const host = (over: Partial<{ id: string; type: string; passwordStrength: number }> = {}) => ({
    id: 'corp-1',
    type: 'corporate',
    passwordStrength: 2,
    ...over,
  });

  it('is deterministic per (host, world seed)', () => {
    const h = host();
    expect(CardEngine.usesCardAuth(h, 7)).toBe(CardEngine.usesCardAuth(h, 7));
  });

  it('can differ between worlds — a new seed reshuffles who uses it', () => {
    const results = new Set(
      Array.from({ length: 40 }, (_, seed) => CardEngine.usesCardAuth(host(), seed)),
    );
    expect(results.size).toBe(2);
  });

  it('never applies to a host with no auth layer at all', () => {
    for (let seed = 0; seed < 60; seed += 1) {
      expect(CardEngine.usesCardAuth(host({ passwordStrength: 0 }), seed)).toBe(false);
    }
  });

  it('only applies to organisations that would issue staff cards', () => {
    for (let seed = 0; seed < 60; seed += 1) {
      expect(CardEngine.usesCardAuth(host({ type: 'isp' }), seed)).toBe(false);
      expect(CardEngine.usesCardAuth(host({ type: 'personal' }), seed)).toBe(false);
    }
  });

  it('is a minority of eligible hosts — it must read as an opportunity', () => {
    let hits = 0;
    const n = 500;
    for (let i = 0; i < n; i += 1) {
      if (CardEngine.usesCardAuth(host({ id: `corp-${i}` }), 3)) hits += 1;
    }
    expect(hits / n).toBeGreaterThan(0.05);
    expect(hits / n).toBeLessThan(0.45);
  });

  it('actually applies to some hosts in the real world', () => {
    const eligible = WORLD_SERVERS.filter((s) =>
      CardEngine.usesCardAuth(s, 1234),
    );
    expect(eligible.length).toBeGreaterThan(0);
    expect(eligible.length).toBeLessThan(WORLD_SERVERS.length);
  });
});

describe('CardEngine — the challenge is answerable', () => {
  it('a complete card answers every challenge a host can put', () => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const cellAsked = CardEngine.challengeFor('corp-b', attempt);
      expect(CardEngine.canRead('p-1', 1, cellAsked)).toBe(true);
      expect(CardEngine.cellFor('p-1', 5, cellAsked)).toHaveLength(CODE_LENGTH);
    }
  });

  it('a card with no coverage answers none of them', () => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      expect(
        CardEngine.canRead('p-1', 0, CardEngine.challengeFor('corp-b', attempt)),
      ).toBe(false);
    }
  });

  it('a partial card eventually gets a cell it CAN answer — never a dead end', () => {
    // The re-challenge loop only terminates if a partial card is guaranteed to
    // hit a covered cell sooner or later. With coverage > 0 it always does.
    for (const coverage of [0.1, 0.4, 0.62]) {
      let found = -1;
      for (let attempt = 0; attempt < 500; attempt += 1) {
        if (CardEngine.canRead('p-1', coverage, CardEngine.challengeFor('corp-b', attempt))) {
          found = attempt;
          break;
        }
      }
      expect(found).toBeGreaterThanOrEqual(0);
    }
  });
});
