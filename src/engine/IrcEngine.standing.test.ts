import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  conditionMet,
  eligibleExchanges,
  standingReact,
  tickIrc,
  cancelPending,
  type IrcWorldContext,
} from './IrcEngine';
import { useIrcStore } from '../store/ircStore';
import { useNemesisStore } from '../store/nemesisStore';
import {
  EXCHANGES,
  GHOST_CHANNEL_ID,
  GHOST_STANDING_LINES,
  ROOM_STANDING_LINES,
  IRC_CHANNELS,
} from '../data/irc';
import {
  EthicsEngine, ETHICS_MIN, ETHICS_MAX, NEUTRAL_RUNG_INDEX, type RungCrossing,
} from './EthicsEngine';

/**
 * The room reads the rung (#324). Atmosphere only — this slice changes what is
 * SAID, never what is possible, and the tests are written to catch it quietly
 * becoming a gate.
 */

const ctx = (ethics: number, over: Partial<IrcWorldContext> = {}): IrcWorldContext => ({
  rating: 50,
  heat: 0,
  hacks: 20,
  ghostContacted: false,
  ethics,
  ...over,
});

const CROSS_DOWN: RungCrossing = {
  direction: 'down',
  from: 'Unknown quantity',
  to: 'Beneath contempt',
  toIndex: 0,
};
const CROSS_UP: RungCrossing = {
  direction: 'up',
  from: 'Unknown quantity',
  to: 'Untouchable',
  toIndex: 10,
};

describe('IrcEngine — the room talks about you differently', () => {
  it('gates content on the rung, in both directions', () => {
    expect(conditionMet({ minRung: 'Respected' }, ctx(ETHICS_MAX))).toBe(true);
    expect(conditionMet({ minRung: 'Respected' }, ctx(ETHICS_MIN))).toBe(false);
    expect(conditionMet({ maxRung: 'Untrustworthy' }, ctx(ETHICS_MIN))).toBe(true);
    expect(conditionMet({ maxRung: 'Untrustworthy' }, ctx(ETHICS_MAX))).toBe(false);
  });

  it('reads the rung, never the number', () => {
    // Two standings on the same rung must be indistinguishable to the relay.
    const values: number[] = [];
    for (let v = ETHICS_MIN; v <= ETHICS_MAX; v++) {
      if (EthicsEngine.rungIndexFor(v) === 0) values.push(v);
    }
    const gate = { maxRung: 'Untrustworthy' } as const;
    expect(new Set(values.map((v) => conditionMet(gate, ctx(v)))).size).toBe(1);
  });

  it('has something to say at every rung — no channel ever runs dry', () => {
    for (const channel of ['uplink', 'market', 'underground']) {
      for (const v of [ETHICS_MIN, 0, ETHICS_MAX]) {
        expect(eligibleExchanges(channel, ctx(v)).length).toBeGreaterThan(0);
      }
    }
  });

  it('says different things at the bottom than at the top', () => {
    const low = eligibleExchanges('uplink', ctx(ETHICS_MIN)).map((e) => e.id);
    const high = eligibleExchanges('uplink', ctx(ETHICS_MAX)).map((e) => e.id);
    expect(low).not.toEqual(high);
    expect(low.some((id) => !high.includes(id))).toBe(true);
    expect(high.some((id) => !low.includes(id))).toBe(true);
  });

  it('gates no channel behind standing — the relay is always readable', () => {
    for (const c of IRC_CHANNELS) {
      // Only the plot-gated ghost DM is ever hidden, and that predates this.
      expect(c.gated === true || c.gated === undefined).toBe(true);
    }
    const gatedByRung = EXCHANGES.filter((e) => e.when?.minRung || e.when?.maxRung);
    expect(gatedByRung.length).toBeGreaterThan(0);
    for (const e of gatedByRung) {
      expect(['uplink', 'market', 'underground']).toContain(e.channel);
    }
  });

  it('never puts a digit in a standing line', () => {
    const all = [
      ...GHOST_STANDING_LINES.up,
      ...GHOST_STANDING_LINES.down,
      ...ROOM_STANDING_LINES.up.flat(),
      ...ROOM_STANDING_LINES.down.flat(),
      ...EXCHANGES.filter((e) => e.when?.minRung || e.when?.maxRung).flatMap((e) =>
        e.lines.map((l) => l.text),
      ),
    ];
    for (const line of all) expect(line).not.toMatch(/\d/);
  });
});

describe('IrcEngine — GHOST_7 has an opinion about what you became', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useIrcStore.getState().reset();
    useNemesisStore.getState().reset();
  });
  afterEach(() => {
    cancelPending();
    vi.useRealTimers();
  });

  it('speaks in her own channel once it is open', () => {
    useIrcStore.getState().unlockGhost();
    standingReact(CROSS_DOWN, 100);
    vi.advanceTimersByTime(60_000);
    const hers = useIrcStore
      .getState()
      .messages.filter((m) => m.channel === GHOST_CHANNEL_ID && m.from === 'GHOST_7');
    expect(hers.length).toBeGreaterThan(0);
    // It is one of HER lines for that direction, with the rungs substituted —
    // not a generic taunt and not a placeholder shipped raw.
    const spoken = GHOST_STANDING_LINES.down.map((l) =>
      l.replaceAll('{rung}', CROSS_DOWN.to).replaceAll('{was}', CROSS_DOWN.from),
    );
    expect(spoken).toContain(hers[0]!.text);
    expect(hers[0]!.text).not.toContain('{');
  });

  it('never touches her story ladder', () => {
    // Her beats key off observedHacks and hostility. What the scene thinks of
    // you must not skip, bring forward or provoke a single one of them — the
    // precedent set when the debug hooks provoked her without counting a hack.
    useIrcStore.getState().unlockGhost();
    const before = useNemesisStore.getState();
    // Every flag her ladder keys on, so a future beat cannot be quietly
    // skipped or brought forward by what the scene thinks of you.
    const snap = (s: typeof before) => ({
      observedHacks: s.observedHacks,
      hostility: s.hostility,
      contacted: s.contacted,
      mockedAt7: s.mockedAt7,
      retaliated: s.retaliated,
      patchedAt18: s.patchedAt18,
      endgameAt25: s.endgameAt25,
      mockedFinale: s.mockedFinale,
    });
    const snapshot = snap(before);
    standingReact(CROSS_DOWN, 100);
    standingReact(CROSS_UP, 200);
    vi.advanceTimersByTime(60_000);
    expect(snap(useNemesisStore.getState())).toEqual(snapshot);
  });

  it('stays quiet while the line is closed', () => {
    standingReact(CROSS_DOWN, 100);
    vi.advanceTimersByTime(60_000);
    const hers = useIrcStore
      .getState()
      .messages.filter((m) => m.channel === GHOST_CHANNEL_ID);
    expect(hers).toHaveLength(0);
  });

  it('fires per crossing, never per tick', () => {
    // The only path into standingReact is a crossing; a thousand ticks at a
    // held standing must not produce one line about it.
    useIrcStore.getState().unlockGhost();
    const before = useIrcStore.getState().messages.length;
    for (let t = 1; t < 400; t++) tickIrc(t, t - 1, ctx(ETHICS_MIN, { ghostContacted: true }));
    vi.advanceTimersByTime(120_000);
    const ghostLines = useIrcStore
      .getState()
      .messages.slice(before)
      .filter((m) =>
        GHOST_STANDING_LINES.down.some((l) =>
          m.text.includes(l.slice(0, 20).replace('{rung}', '').replace('{was}', '')),
        ),
      );
    expect(ghostLines).toHaveLength(0);
  });
});

describe('IrcEngine — the wire decides who gets to talk to her', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useIrcStore.getState().reset();
    useNemesisStore.getState().reset();
  });
  afterEach(() => {
    cancelPending();
    vi.useRealTimers();
  });

  it('keeps the plot condition — contact alone is still required', () => {
    tickIrc(10, 9, ctx(ETHICS_MIN, { ghostContacted: false }));
    expect(useIrcStore.getState().ghostUnlocked).toBe(false);
  });

  it('will not open a line to somebody nobody has a word for', () => {
    useNemesisStore.setState({ contacted: true });
    tickIrc(10, 9, ctx(0, { ghostContacted: true }));
    expect(EthicsEngine.rungIndexFor(0)).toBe(NEUTRAL_RUNG_INDEX);
    expect(useIrcStore.getState().ghostUnlocked).toBe(false);
  });

  it('opens the line with an opinion, not just an announcement', () => {
    // The channel opens BECAUSE the wire started saying something about you, so
    // the first thing through it should be her saying what. This is also what
    // guarantees she reacts at all: crossings can happen long before she makes
    // contact, and a reaction that needs an already-open line could never fire.
    useNemesisStore.setState({ contacted: true });
    tickIrc(10, 9, ctx(ETHICS_MIN, { ghostContacted: true }));
    vi.advanceTimersByTime(60_000);
    const hers = useIrcStore
      .getState()
      .messages.filter((m) => m.channel === GHOST_CHANNEL_ID);
    expect(hers.length).toBeGreaterThan(1);
    const spoken = GHOST_STANDING_LINES.down.map((l) =>
      l
        .replaceAll('{rung}', EthicsEngine.rungFor(ETHICS_MIN))
        .replaceAll('{was}', EthicsEngine.ETHICS_RUNGS[NEUTRAL_RUNG_INDEX]!),
    );
    expect(spoken).toContain(hers[hers.length - 1]!.text);
  });

  it('opens it in either direction — notorious is as interesting as trusted', () => {
    useNemesisStore.setState({ contacted: true });
    tickIrc(10, 9, ctx(ETHICS_MIN, { ghostContacted: true }));
    expect(useIrcStore.getState().ghostUnlocked).toBe(true);

    useIrcStore.getState().reset();
    tickIrc(10, 9, ctx(ETHICS_MAX, { ghostContacted: true }));
    expect(useIrcStore.getState().ghostUnlocked).toBe(true);
  });
});
