import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import { EthicsEngine, ETHICS_MIN, ETHICS_MAX } from '../engine/EthicsEngine';
import { STANDING_UP, STANDING_DOWN, standingBeatFor } from '../data/standingMail';
import { CHATTER_HANDLES } from '../data/irc';

/**
 * The telegraph (#327). A player must never discover their standing only after
 * it has hardened — every other consequence system in this game announces
 * itself first, and this was the one that did not.
 *
 * These assert the CHANNEL's behaviour — fires once per crossing, silent inside
 * a rung, names the rung and never the number — and never a figure, because the
 * boundaries are expected to move in the judgement pass (#325).
 */

const inbox = () => useGameStore.getState().mail;
const standingMail = () =>
  inbox().filter((m) =>
    [...STANDING_UP, ...STANDING_DOWN].some((b) => b.subject === m.subject),
  );

/** Move the standing and let the drain run, exactly as `tick` does. */
function shiftAndSettle(n: number): void {
  usePlayerStore.getState().shiftEthics(n);
  useGameStore.getState().deliverStandingCrossing();
}

describe('gameStore — the scene tells you which way you are going', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('says nothing while the standing holds inside a rung', () => {
    // However many contracts land, a standing that has not crossed a boundary
    // is not news. A channel that speaks on every job teaches you to ignore it.
    for (let i = 0; i < 12; i++) shiftAndSettle(0);
    expect(standingMail()).toHaveLength(0);
  });

  it('fires exactly once when the standing crosses a rung', () => {
    shiftAndSettle(ETHICS_MAX);
    expect(standingMail()).toHaveLength(1);
    // …and stays quiet afterwards, however many times the drain runs.
    for (let i = 0; i < 10; i++) useGameStore.getState().deliverStandingCrossing();
    expect(standingMail()).toHaveLength(1);
  });

  it('marks a crossing in both directions', () => {
    shiftAndSettle(ETHICS_MAX);
    expect(standingMail()).toHaveLength(1);
    shiftAndSettle(ETHICS_MIN - ETHICS_MAX);
    expect(standingMail()).toHaveLength(2);
  });

  it('reads as somebody noticing rather than as a status report', () => {
    shiftAndSettle(ETHICS_MIN);
    const m = standingMail()[0]!;
    // A handle off the relay wrote to you. Not SYSTEM, not the game.
    expect(m.from).not.toMatch(/system|standing|notice/i);
    expect(m.from).toMatch(/^[A-Z0-9_]+$/);
    expect(m.body.length).toBeGreaterThan(80);
  });

  it('names the rung and never the number', () => {
    shiftAndSettle(ETHICS_MIN);
    const m = standingMail()[0]!;
    expect(m.body).toContain(EthicsEngine.rungFor(ETHICS_MIN));
    expect(m.body).not.toMatch(/\d/);
    // The placeholders were substituted, not shipped.
    expect(m.body).not.toContain('{');
  });

  it('does not replay the same words when you cross back and forth', () => {
    shiftAndSettle(ETHICS_MAX); // up
    shiftAndSettle(ETHICS_MIN - ETHICS_MAX); // down
    shiftAndSettle(ETHICS_MAX - ETHICS_MIN); // up again
    const ups = standingMail().filter((m) =>
      STANDING_UP.some((b) => b.subject === m.subject),
    );
    expect(ups).toHaveLength(2);
    expect(ups[0]!.subject).not.toBe(ups[1]!.subject);
  });

  it('gates nothing — this is a warning channel, not a consequence', () => {
    const before = usePlayerStore.getState();
    const tools = before.software.length;
    const credits = useGameStore.getState().credits;
    shiftAndSettle(ETHICS_MIN);
    expect(usePlayerStore.getState().software).toHaveLength(tools);
    expect(useGameStore.getState().credits).toBe(credits);
    expect(usePlayerStore.getState().heat).toBe(before.heat);
  });

  it('warns early enough to teach rather than to eulogise', () => {
    // A first crossing must be inside the first handful of contracts, or the
    // channel only ever arrives to explain a hole somebody is already in.
    const perContract = Math.abs(EthicsEngine.deltaFor('phish'));
    let e = 0;
    let jobs = 0;
    while (EthicsEngine.rungIndexFor(e) === EthicsEngine.NEUTRAL_RUNG_INDEX) {
      e -= perContract;
      jobs++;
    }
    expect(jobs).toBeLessThanOrEqual(4);
  });

  it('a new identity starts with nothing to announce', () => {
    expect(usePlayerStore.getState().announcedRung).toBe(EthicsEngine.NEUTRAL_RUNG_INDEX);
    expect(usePlayerStore.getState().standingRemarks).toBe(0);
    useGameStore.getState().deliverStandingCrossing();
    expect(standingMail()).toHaveLength(0);
  });
});

describe('playerStore — the crossing is consumed once', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('reports a crossing and then marks it spoken for', () => {
    usePlayerStore.getState().shiftEthics(ETHICS_MAX);
    const first = usePlayerStore.getState().consumeStandingCrossing();
    expect(first?.direction).toBe('up');
    expect(first?.to).toBe(EthicsEngine.rungFor(ETHICS_MAX));
    expect(usePlayerStore.getState().consumeStandingCrossing()).toBeNull();
  });

  it('reports a multi-rung fall as one event naming where you landed', () => {
    usePlayerStore.getState().shiftEthics(ETHICS_MIN);
    const c = usePlayerStore.getState().consumeStandingCrossing()!;
    expect(c.direction).toBe('down');
    expect(c.to).toBe(EthicsEngine.rungFor(ETHICS_MIN));
    expect(usePlayerStore.getState().consumeStandingCrossing()).toBeNull();
  });

  it('rotates the voice with every remark', () => {
    usePlayerStore.getState().shiftEthics(ETHICS_MAX);
    expect(usePlayerStore.getState().consumeStandingCrossing()!.remark).toBe(0);
    usePlayerStore.getState().shiftEthics(ETHICS_MIN - ETHICS_MAX);
    expect(usePlayerStore.getState().consumeStandingCrossing()!.remark).toBe(1);
  });
});

describe('standingMail — the catalog', () => {
  const ALL = [...STANDING_UP, ...STANDING_DOWN];

  it('has enough voices in each direction to rotate', () => {
    // One beat per direction would replay verbatim on the second crossing.
    expect(STANDING_UP.length).toBeGreaterThanOrEqual(3);
    expect(STANDING_DOWN.length).toBeGreaterThanOrEqual(3);
  });

  it('never contains a digit — the number stays behind the curtain', () => {
    for (const b of ALL) {
      expect(b.body).not.toMatch(/\d/);
      expect(b.subject).not.toMatch(/\d/);
    }
  });

  it('names both rungs, so a crossing reads as a move rather than a state', () => {
    for (const b of ALL) {
      expect(b.body).toContain('{rung}');
      expect(b.body).toContain('{was}');
    }
  });

  it('is written by handles from the relay', () => {
    for (const b of ALL) expect(CHATTER_HANDLES).toContain(b.from);
  });

  it('rotates through every voice before repeating one', () => {
    const subjects = new Set(
      Array.from({ length: STANDING_DOWN.length }, (_, i) =>
        standingBeatFor('down', i).subject,
      ),
    );
    expect(subjects.size).toBe(STANDING_DOWN.length);
  });
});
