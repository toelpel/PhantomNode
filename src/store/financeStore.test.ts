import { beforeEach, describe, it, expect } from 'vitest';
import { useFinanceStore } from './financeStore';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import { FinanceEngine } from '../engine/FinanceEngine';

/**
 * The upkeep clock: schedule → warn → charge, with a missed charge carrying as
 * arrears. Slice #302 stops at recording arrears; repossession is #303.
 */
describe('financeStore — the upkeep clock', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset(); // also resets finance
  });

  const rate = () => FinanceEngine.upkeepFor(usePlayerStore.getState().hardware);

  it('starts unscheduled and schedules the first bill forward from the first tick', () => {
    expect(useFinanceStore.getState().dueTick).toBe(0);
    useFinanceStore.getState().tickFinance(100);
    expect(useFinanceStore.getState().dueTick).toBe(FinanceEngine.nextDueTick(100));
  });

  it('does not charge on the tick that schedules it — nobody pays for time before the meter', () => {
    const before = useGameStore.getState().credits;
    useFinanceStore.getState().tickFinance(100);
    expect(useGameStore.getState().credits).toBe(before);
  });

  it('warns once inside the window, not every tick', () => {
    useFinanceStore.getState().tickFinance(0);
    const due = useFinanceStore.getState().dueTick;
    const warnAt = due - FinanceEngine.WARN_LEAD_TICKS;

    useFinanceStore.getState().tickFinance(warnAt);
    expect(useFinanceStore.getState().warned).toBe(true);
    const mailCount = useGameStore.getState().mail.length;

    useFinanceStore.getState().tickFinance(warnAt + 1);
    expect(useGameStore.getState().mail.length).toBe(mailCount);
  });

  it('takes the bill when it falls due and schedules the next one', () => {
    useFinanceStore.getState().tickFinance(0);
    const due = useFinanceStore.getState().dueTick;
    const before = useGameStore.getState().credits;
    const owed = rate();

    useFinanceStore.getState().tickFinance(due);

    expect(useGameStore.getState().credits).toBe(before - owed);
    expect(useFinanceStore.getState().arrears).toBe(0);
    expect(useFinanceStore.getState().dueTick).toBe(FinanceEngine.nextDueTick(due));
    expect(useFinanceStore.getState().warned).toBe(false);
  });

  it('records arrears when the balance does not cover it, and leaves the balance alone', () => {
    useFinanceStore.getState().tickFinance(0);
    const due = useFinanceStore.getState().dueTick;
    useGameStore.setState({ credits: 1 });

    useFinanceStore.getState().tickFinance(due);

    // All-or-nothing: draining the player to zero AND leaving them in debt
    // would remove their ability to trade their way out of it.
    expect(useGameStore.getState().credits).toBe(1);
    expect(useFinanceStore.getState().arrears).toBe(rate());
  });

  it('carries arrears into the next bill rather than compounding them twice', () => {
    useFinanceStore.getState().tickFinance(0);
    const due1 = useFinanceStore.getState().dueTick;
    useGameStore.setState({ credits: 0 });
    useFinanceStore.getState().tickFinance(due1);
    expect(useFinanceStore.getState().arrears).toBe(rate());

    const due2 = useFinanceStore.getState().dueTick;
    useFinanceStore.getState().tickFinance(due2);
    // One cycle's rate added to the outstanding — not the outstanding doubled.
    expect(useFinanceStore.getState().arrears).toBe(rate() * 2);
  });

  it('clears everything once the balance can cover the backlog', () => {
    useFinanceStore.getState().tickFinance(0);
    useGameStore.setState({ credits: 0 });
    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);
    expect(useFinanceStore.getState().arrears).toBeGreaterThan(0);

    useGameStore.setState({ credits: 999_999 });
    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);
    expect(useFinanceStore.getState().arrears).toBe(0);
  });

  it('settles early on demand and reschedules from that moment', () => {
    useFinanceStore.getState().tickFinance(0);
    const before = useGameStore.getState().credits;

    expect(useFinanceStore.getState().payNow(500)).toBe(true);

    expect(useGameStore.getState().credits).toBe(before - rate());
    expect(useFinanceStore.getState().dueTick).toBe(FinanceEngine.nextDueTick(500));
  });

  it('settles arrears alone and leaves the next bill on its own schedule', () => {
    // The readout must be able to say "¢N late" and have the click cost exactly
    // ¢N. Blending the coming cycle into that figure made the taskbar call a
    // sum overdue that mostly was not — found by looking at the rendered state,
    // not by a test.
    useFinanceStore.getState().tickFinance(0);
    useGameStore.setState({ credits: 0 });
    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);
    const late = useFinanceStore.getState().arrears;
    const due = useFinanceStore.getState().dueTick;
    expect(late).toBeGreaterThan(0);

    useGameStore.setState({ credits: late });
    expect(useFinanceStore.getState().payNow(due + 10)).toBe(true);

    expect(useGameStore.getState().credits).toBe(0);
    expect(useFinanceStore.getState().arrears).toBe(0);
    expect(useFinanceStore.getState().dueTick).toBe(due);
  });

  it('refuses to settle early when the balance cannot cover it, and takes nothing', () => {
    useFinanceStore.getState().tickFinance(0);
    useGameStore.setState({ credits: 1 });
    expect(useFinanceStore.getState().payNow(500)).toBe(false);
    expect(useGameStore.getState().credits).toBe(1);
  });

  it('cannot be settled before the meter is scheduled', () => {
    expect(useFinanceStore.getState().payNow(10)).toBe(false);
  });

  it('bills the rig that is actually installed — an upgrade shows up on the next charge', () => {
    useFinanceStore.getState().tickFinance(0);
    const cheap = rate();
    usePlayerStore.setState((s) => ({ hardware: { ...s.hardware, gpu: s.hardware.gpu + 3 } }));
    expect(rate()).toBeGreaterThan(cheap);

    useGameStore.setState({ credits: 999_999 });
    const before = useGameStore.getState().credits;
    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);
    expect(useGameStore.getState().credits).toBe(before - rate());
  });

  /**
   * The failure mode this schedule is most exposed to. The clock advances by
   * `speed`, so a periodic `tick % N` schedule is skipped entirely at 4× — the
   * documented bug that silently halved the stock drift. An absolute due tick
   * compared with `>=` cannot be stepped over, which is why the billing clock
   * is built as a deadline rather than a period.
   */
  it('still charges when the clock is running fast and steps over the due tick', () => {
    useFinanceStore.getState().tickFinance(0);
    const due = useFinanceStore.getState().dueTick;
    const before = useGameStore.getState().credits;

    // 4× never lands exactly on the due tick.
    expect(due % 4).not.toBe(3);
    useFinanceStore.getState().tickFinance(due + 3);

    expect(useGameStore.getState().credits).toBe(before - rate());
    expect(useFinanceStore.getState().dueTick).toBeGreaterThan(due);
  });

  it('is wiped for a new identity', () => {
    useFinanceStore.getState().tickFinance(0);
    useGameStore.setState({ credits: 0 });
    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);
    expect(useFinanceStore.getState().arrears).toBeGreaterThan(0);

    useFinanceStore.getState().reset();
    expect(useFinanceStore.getState()).toMatchObject({ dueTick: 0, arrears: 0, warned: false });
  });
});
