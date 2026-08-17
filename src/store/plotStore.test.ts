import { beforeEach, describe, it, expect } from 'vitest';
import { usePlotStore } from './plotStore';
import { useGameStore } from './gameStore';
import { useNemesisStore } from './nemesisStore';
import { S1_SCENES, type PlotApi } from '../data/s1plot';
import { EthicsEngine, ETHICS_MIN, ETHICS_MAX } from '../engine/EthicsEngine';
import { declineTheUgliest, takeEverything } from '../engine/EthicsCareer';

/**
 * The plot scheduler-chain: startArc enqueues the opening; tickPlot fires due
 * beats (posting mail/news), enqueues successors, and never fires a beat twice.
 */
describe('plotStore — the Phantom Node arc', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset(); // also resets the plot + mail/news
  });

  const mailCount = () => useGameStore.getState().mail.length;

  it('does not run before it is started', () => {
    usePlotStore.getState().tickPlot(100000);
    expect(usePlotStore.getState().fired).toEqual([]);
  });

  it('startArc enqueues the opening beat (idempotent)', () => {
    usePlotStore.getState().startArc(0);
    expect(usePlotStore.getState().started).toBe(true);
    expect(usePlotStore.getState().pending).toHaveLength(1);
    usePlotStore.getState().startArc(0); // second call is a no-op
    expect(usePlotStore.getState().pending).toHaveLength(1);
  });

  it('fires the opening once its tick is crossed and enqueues the successor', () => {
    usePlotStore.getState().startArc(0);
    const runAt = usePlotStore.getState().pending[0]!.runAtTick;
    usePlotStore.getState().tickPlot(runAt);
    expect(usePlotStore.getState().fired).toContain('1.1');
    // 1.1 → schedules 1.2.
    expect(usePlotStore.getState().pending.some((b) => b.scene === 2)).toBe(true);
  });

  it('runs the whole chain to its end, posting mail along the way', () => {
    usePlotStore.getState().startArc(0);
    const before = mailCount();
    // Advance well past every scheduled beat.
    for (let t = 0; t <= 2000; t += 50) usePlotStore.getState().tickPlot(t);
    expect(usePlotStore.getState().fired).toEqual(
      expect.arrayContaining(['1.1', '1.2', '1.3']),
    );
    expect(mailCount()).toBeGreaterThan(before); // 1.2 + 1.3 post mail
  });

  it('never fires a beat twice (idempotent across repeated ticks)', () => {
    usePlotStore.getState().startArc(0);
    for (let i = 0; i < 3; i++) for (let t = 0; t <= 3000; t += 50) usePlotStore.getState().tickPlot(t);
    const fired = usePlotStore.getState().fired;
    expect(new Set(fired).size).toBe(fired.length); // no duplicates
    // Exactly the opening beats, nothing repeated.
    expect(fired.filter((k) => k === '1.1')).toHaveLength(1);
  });
});

describe('plotStore — migrated rating-milestone mail (#188)', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  // addMail prepends (newest first), so the freshest mail is at index 0.
  const newest = (n: number) => useGameStore.getState().mail.slice(0, n).map((m) => m.from);

  it('fires the HELIX proposal at rating 20 with the right faction', () => {
    const before = useGameStore.getState().mail.length;
    usePlotStore.getState().tickRating(20);
    const mail = useGameStore.getState().mail;
    expect(mail.length).toBe(before + 1);
    const helix = mail[0]!;
    expect(helix.from).toBe('HELIX Industries');
    expect(helix.faction).toBe('helix');
    expect(usePlotStore.getState().fired).toContain('r.helix');
  });

  it('does not fire a beat below its threshold', () => {
    const before = useGameStore.getState().mail.length;
    usePlotStore.getState().tickRating(19);
    expect(useGameStore.getState().mail.length).toBe(before);
    expect(usePlotStore.getState().fired).not.toContain('r.helix');
  });

  it('fires every crossed beat at once, and never re-fires', () => {
    const before = useGameStore.getState().mail.length;
    usePlotStore.getState().tickRating(65); // crosses 20, 40, 60 together
    expect(useGameStore.getState().mail.length).toBe(before + 3);
    expect(new Set(newest(3))).toEqual(
      new Set(['HELIX Industries', 'VANCE Corporation', '[REDACTED]']),
    );
    // A second call at the same/higher rating adds nothing.
    const after = useGameStore.getState().mail.length;
    usePlotStore.getState().tickRating(100);
    expect(useGameStore.getState().mail.length).toBe(after);
  });

  it('shares the fire-once set, so a reload (persisted `fired`) will not repeat it', () => {
    usePlotStore.getState().tickRating(20);
    const fired = usePlotStore.getState().fired;
    expect(fired.filter((k) => k === 'r.helix')).toHaveLength(1);
  });
});

describe('plotStore — the loyalty fork', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('commits when you first take a faction contract', () => {
    expect(usePlotStore.getState().alignLoyalty('helix')).toBe('committed');
    expect(usePlotStore.getState().loyalty).toBe(-1);
    expect(usePlotStore.getState().flags['committed:helix']).toBe(true);
  });

  it('re-taking your own side changes nothing', () => {
    usePlotStore.getState().alignLoyalty('vance');
    expect(usePlotStore.getState().alignLoyalty('vance')).toBe('unchanged');
    expect(usePlotStore.getState().loyalty).toBe(1);
  });

  it('switching sides defects, flips loyalty, and provokes GHOST_7', () => {
    usePlotStore.getState().alignLoyalty('helix'); // loyalty -1
    const hostBefore = useNemesisStore.getState().hostility;
    expect(usePlotStore.getState().alignLoyalty('vance')).toBe('defected');
    expect(usePlotStore.getState().loyalty).toBe(1);
    expect(usePlotStore.getState().flags.defected).toBe(true);
    expect(useNemesisStore.getState().hostility).toBeGreaterThan(hostBefore);
  });

  it('setFlag records a passive action-gate flag', () => {
    usePlotStore.getState().setFlag('usedBackdoor');
    expect(usePlotStore.getState().flags.usedBackdoor).toBe(true);
  });
});

describe('plotStore — the number-race finale', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('nudges toward your committed side, and not at all while uncommitted', () => {
    usePlotStore.getState().nudgeRace(5); // uncommitted → no-op
    expect(usePlotStore.getState().raceVars).toEqual({ backdoorControl: 0, purgeProgress: 0 });

    usePlotStore.getState().alignLoyalty('vance'); // loyalty +1 → control
    usePlotStore.getState().nudgeRace(7);
    expect(usePlotStore.getState().raceVars.backdoorControl).toBe(7);
    expect(usePlotStore.getState().raceVars.purgeProgress).toBe(0);
  });

  it('helix nudges the purge side', () => {
    usePlotStore.getState().alignLoyalty('helix'); // loyalty -1 → purge
    usePlotStore.getState().nudgeRace(4);
    expect(usePlotStore.getState().raceVars.purgeProgress).toBe(4);
  });

  it('resolves to the leading side, coloured by the standing', () => {
    usePlotStore.getState().alignLoyalty('vance');
    usePlotStore.getState().nudgeRace(10); // control 10 > purge 0
    // Values come from the ladder, never typed in: the threshold is stated once
    // in EthicsEngine and this suite must not become a second place it lives.
    expect(usePlotStore.getState().resolveFinale(ETHICS_MAX)).toEqual({
      outcome: 'control',
      clean: true,
    });
    expect(usePlotStore.getState().resolveFinale(ETHICS_MIN)).toEqual({
      outcome: 'control',
      clean: false,
    });
  });

  it('reads the same rung the player is shown', () => {
    for (const v of [ETHICS_MIN, -40, 0, 40, ETHICS_MAX]) {
      expect(usePlotStore.getState().resolveFinale(v).clean).toBe(
        EthicsEngine.isCleanStanding(v),
      );
    }
  });

  it('can end either way from a career somebody might actually play', () => {
    expect(usePlotStore.getState().resolveFinale(declineTheUgliest(3, 'independent')).clean)
      .toBe(true);
    expect(usePlotStore.getState().resolveFinale(takeEverything(3, 'independent')).clean)
      .toBe(false);
  });

  it('a tied race is a draw, whatever the standing', () => {
    // The outcome fork is untouched by #322 — only the clean flag moved.
    expect(usePlotStore.getState().resolveFinale(0).outcome).toBe('draw');
    expect(usePlotStore.getState().resolveFinale(ETHICS_MAX).outcome).toBe('draw');
  });
});

describe('s1plot — recruitment branches on loyalty', () => {
  const senderFor = (loyalty: -1 | 0 | 1): string => {
    let from = '';
    const api: PlotApi = {
      tick: 0,
      loyalty,
      flags: {},
      mail: (m) => {
        from = m.from;
      },
      news: () => {},
      heat: () => {},
    };
    S1_SCENES['2.1']!.run(api);
    return from;
  };

  it('picks the side that recruited you, or a two-way tease when uncommitted', () => {
    expect(senderFor(-1)).toContain('HELIX');
    expect(senderFor(1)).toContain('VANCE');
    expect(senderFor(0)).toBe('SHARD');
  });
});

describe('s1plot — NPC fallback + dead-man\'s switch', () => {
  const runScene = (
    key: string,
    over: { loyalty?: -1 | 0 | 1; flags?: Record<string, boolean> } = {},
  ) => {
    const out = { news: [] as string[], mail: [] as string[], heat: 0 };
    const api: PlotApi = {
      tick: 0,
      loyalty: over.loyalty ?? 0,
      flags: over.flags ?? {},
      mail: (m) => out.mail.push(m.from),
      news: (h) => out.news.push(h),
      heat: (n) => (out.heat += n),
    };
    S1_SCENES[key]!.run(api);
    return out;
  };

  it('NPC fallback: an uncommitted player watches a rival force the issue', () => {
    const out = runScene('2.2', { loyalty: 0 });
    expect(out.news.join(' ')).toContain('Rival operator');
  });

  it('NPC fallback: a committed player drives it themselves (no rival takeover)', () => {
    const out = runScene('2.2', { loyalty: 1 });
    expect(out.news).toHaveLength(0);
  });

  it("dead-man's switch: defused if you rode the previous owner's backdoor", () => {
    const out = runScene('2.3', { flags: { usedBackdoor: true } });
    expect(out.heat).toBe(0);
    expect(out.news).toHaveLength(0);
  });

  it("dead-man's switch: fires (heat + public leak) if you never used the backdoor", () => {
    const out = runScene('2.3', { flags: {} });
    expect(out.heat).toBeGreaterThan(0);
    expect(out.news.join(' ')).toContain('data dump');
  });
});
