import { beforeEach, describe, it, expect } from 'vitest';
import { useFinanceStore } from './financeStore';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import { useLegalStore } from './legalStore';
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

  it('settles early on demand and EXTENDS the schedule rather than restarting it', () => {
    // This assertion used to read `nextDueTick(500)` — the clock restarting
    // from the moment of payment. That encoded a real fehlanreiz: settling at
    // 3,800 of a 4,000 cycle burned the 200 ticks already paid for, so paying
    // early cost you time. The test was right about the old behaviour and
    // wrong about the design; both are fixed here.
    useFinanceStore.getState().tickFinance(0);
    const due = useFinanceStore.getState().dueTick;
    const before = useGameStore.getState().credits;

    expect(useFinanceStore.getState().payNow(500)).toBe(true);

    expect(useGameStore.getState().credits).toBe(before - rate());
    expect(useFinanceStore.getState().dueTick).toBe(due + FinanceEngine.BILLING_PERIOD_TICKS);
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

/**
 * Default: one cycle of grace, then the yard takes the board apart a part at a
 * time. Deliberately independent of the legal ladder — debt is not a crime.
 */
describe('financeStore — default and repossession', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  /** Miss `n` consecutive bills with an empty account. */
  const missCycles = (n: number) => {
    useFinanceStore.getState().tickFinance(0);
    useGameStore.setState({ credits: 0 });
    for (let i = 0; i < n; i++) {
      useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);
    }
  };

  it('gives a cycle of grace — the first miss takes nothing off the board', () => {
    const before = { ...usePlayerStore.getState().hardware };
    missCycles(1);
    expect(useFinanceStore.getState().missedCycles).toBe(1);
    expect(usePlayerStore.getState().hardware).toEqual(before);
  });

  it('takes a part once the grace is used up', () => {
    usePlayerStore.setState((s) => ({ hardware: { ...s.hardware, soundcard: 2 } }));
    missCycles(2);
    expect(usePlayerStore.getState().hardware.soundcard).toBe(1);
  });

  it('settles the debt by what the part was worth', () => {
    usePlayerStore.setState((s) => ({ hardware: { ...s.hardware, soundcard: 2 } }));
    useFinanceStore.getState().tickFinance(0);
    useGameStore.setState({ credits: 0 });
    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);
    const owedBefore = useFinanceStore.getState().arrears;

    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);

    // Two cycles have accrued, then a part came off the total.
    expect(useFinanceStore.getState().arrears).toBeLessThan(owedBefore * 2);
  });

  it('stops at the stock board rather than taking the machine itself', () => {
    // Already bare: repossession has nothing to take and must not loop, throw,
    // or drive any axis below the board the game boots with.
    const stock = { ...usePlayerStore.getState().hardware };
    missCycles(6);
    expect(usePlayerStore.getState().hardware).toEqual(stock);
    expect(useFinanceStore.getState().arrears).toBeGreaterThan(0);
  });

  it('folds a loadout the board can no longer run', () => {
    usePlayerStore.setState((s) => ({
      hardware: { ...s.hardware, cpuSlots: 6 },
      pendingLoadout: s.software.slice(0, 3).map((t) => ({ category: t.category, toolId: t.id })),
    }));
    const wide = usePlayerStore.getState().pendingLoadout!.length;

    // Strip everything above the stock board, which ends at cpuSlots.
    missCycles(30);

    const folded = usePlayerStore.getState().pendingLoadout!;
    expect(usePlayerStore.getState().hardware.cpuSlots).toBeLessThan(6);
    expect(folded.length).toBeLessThanOrEqual(wide);
  });

  it('recovers: clearing the arrears puts the grace back', () => {
    missCycles(2);
    expect(useFinanceStore.getState().missedCycles).toBeGreaterThan(0);

    useGameStore.setState({ credits: 999_999 });
    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);

    expect(useFinanceStore.getState().arrears).toBe(0);
    expect(useFinanceStore.getState().missedCycles).toBe(0);
  });

  it('lets the player buy back what was taken', () => {
    usePlayerStore.setState((s) => ({ hardware: { ...s.hardware, soundcard: 2 } }));
    missCycles(2);
    expect(usePlayerStore.getState().hardware.soundcard).toBe(1);

    useGameStore.setState({ credits: 999_999 });
    usePlayerStore.getState().upgradeHardware('soundcard');
    expect(usePlayerStore.getState().hardware.soundcard).toBe(2);
  });

  it('never opens a legal case — debt is not a crime', () => {
    missCycles(4);
    expect(useLegalStore.getState().stage).toBe('clear');
  });

  it('is wiped for a new identity', () => {
    missCycles(3);
    useGameStore.getState().hardReset();
    expect(useFinanceStore.getState().missedCycles).toBe(0);
    expect(useFinanceStore.getState().arrears).toBe(0);
  });
});

describe('financeStore — a seized part is worth what it is worth', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('returns the surplus when the part covers more than the debt', () => {
    // Found in the browser, not in a test: a ¢1,320 sound card was taken
    // against a ¢570 debt and the difference simply vanished. The seizure
    // notice promises a credit and an outstanding figure; swallowing the rest
    // makes that notice a lie.
    //
    // The debt is set DIRECTLY rather than accrued by missing bills. An earlier
    // version let two missed cycles produce it, which quietly tied the test to
    // the upkeep rate — the #306 balance pass raised the weights fivefold and
    // this stopped being a surplus case at all. A test for "what happens when
    // the part is worth more than the debt" must construct that condition, not
    // inherit it from tuning.
    usePlayerStore.setState((s) => ({ hardware: { ...s.hardware, soundcard: 2 } }));
    useFinanceStore.getState().tickFinance(0);
    useGameStore.setState({ credits: 0 });
    useFinanceStore.setState({ arrears: 100, missedCycles: 2 });

    useFinanceStore.getState().repossess();

    expect(useFinanceStore.getState().arrears).toBe(0);
    expect(useGameStore.getState().credits).toBeGreaterThan(0);
  });

  it('returns nothing when the part does not cover the debt', () => {
    usePlayerStore.setState((s) => ({ hardware: { ...s.hardware, soundcard: 2 } }));
    useFinanceStore.getState().tickFinance(0);
    useGameStore.setState({ credits: 0 });
    // Pile up a debt far beyond one cheap card.
    useFinanceStore.setState({ arrears: 500_000, missedCycles: 2 });
    useFinanceStore.getState().repossess();

    expect(useGameStore.getState().credits).toBe(0);
    expect(useFinanceStore.getState().arrears).toBeGreaterThan(0);
  });
});

/**
 * Borrowing. The whole point of the slice is that a loan reuses the machinery
 * already built: it raises the recurring bill, misses the same deadline, and
 * defaults into the same repossession. No second ladder.
 */
describe('financeStore — borrowing', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
    useFinanceStore.getState().tickFinance(1); // seed the ratchet + schedule
  });

  it('puts the money on the balance and the debt on the books', () => {
    const before = useGameStore.getState().credits;
    expect(useFinanceStore.getState().borrow(5000)).toBe(true);
    expect(useGameStore.getState().credits).toBe(before + 5000);
    expect(useFinanceStore.getState().principal).toBe(5000);
  });

  it('refuses a draw beyond the limit rather than quietly shrinking it', () => {
    const room = FinanceEngine.borrowableNow(
      useFinanceStore.getState().creditRating,
      useFinanceStore.getState().principal,
    );
    const before = useGameStore.getState().credits;
    expect(useFinanceStore.getState().borrow(room + 1)).toBe(false);
    expect(useGameStore.getState().credits).toBe(before);
    expect(useFinanceStore.getState().principal).toBe(0);
  });

  it('refuses nonsense amounts', () => {
    expect(useFinanceStore.getState().borrow(0)).toBe(false);
    expect(useFinanceStore.getState().borrow(-5000)).toBe(false);
  });

  it('raises the recurring bill by the interest — a loan is a running cost', () => {
    const plain = FinanceEngine.billFor(usePlayerStore.getState().hardware, 0, 0);
    useFinanceStore.getState().borrow(5000);
    expect(FinanceEngine.billFor(usePlayerStore.getState().hardware, useFinanceStore.getState().principal, 0)).toBeGreaterThan(plain);
  });

  it('charges that interest on the next bill, and carries the principal', () => {
    useFinanceStore.getState().borrow(5000);
    useGameStore.setState({ credits: 999_999 });
    const before = useGameStore.getState().credits;
    const owed = FinanceEngine.billFor(usePlayerStore.getState().hardware, useFinanceStore.getState().principal, 0);

    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);

    expect(useGameStore.getState().credits).toBe(before - owed);
    // The principal is CARRIED, not repaid by the bill.
    expect(useFinanceStore.getState().principal).toBe(5000);
  });

  it('takes what the balance covers on repayment, and reduces the bill', () => {
    useFinanceStore.getState().borrow(5000);
    const withLoan = FinanceEngine.billFor(usePlayerStore.getState().hardware, useFinanceStore.getState().principal, 0);
    useGameStore.setState({ credits: 2000 });

    expect(useFinanceStore.getState().repay(5000)).toBe(2000);
    expect(useFinanceStore.getState().principal).toBe(3000);
    expect(FinanceEngine.billFor(usePlayerStore.getState().hardware, useFinanceStore.getState().principal, 0)).toBeLessThan(withLoan);
  });

  it('clears the loan on full repayment and stops charging interest', () => {
    useFinanceStore.getState().borrow(5000);
    useGameStore.setState({ credits: 999_999 });
    useFinanceStore.getState().repay(5000);
    expect(useFinanceStore.getState().principal).toBe(0);
    expect(FinanceEngine.billFor(usePlayerStore.getState().hardware, 0, 0)).toBe(FinanceEngine.billFor(usePlayerStore.getState().hardware, useFinanceStore.getState().principal, 0));
  });

  it('repays nothing when there is nothing to repay or nothing to pay with', () => {
    expect(useFinanceStore.getState().repay(1000)).toBe(0);
    useFinanceStore.getState().borrow(5000);
    useGameStore.setState({ credits: 0 });
    expect(useFinanceStore.getState().repay(1000)).toBe(0);
  });

  it('lets standing earned later raise the limit, and never lowers it again', () => {
    const early = FinanceEngine.borrowableNow(useFinanceStore.getState().creditRating, 0);
    usePlayerStore.setState({ rating: 60 });
    useFinanceStore.getState().tickFinance(2);
    const rich = FinanceEngine.borrowableNow(useFinanceStore.getState().creditRating, 0);
    expect(rich).toBeGreaterThan(early);

    // Fall from grace: the bank still remembers.
    usePlayerStore.setState({ rating: 1 });
    useFinanceStore.getState().tickFinance(3);
    expect(useFinanceStore.getState().creditRating).toBe(60);
  });

  it('defaults through the SAME repossession path — no second ladder', () => {
    usePlayerStore.setState((s) => ({ hardware: { ...s.hardware, soundcard: 2 } }));
    useFinanceStore.getState().borrow(5000);
    useGameStore.setState({ credits: 0 });

    // Two missed bills: the interest is what goes unpaid, and the yard comes.
    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);
    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);

    expect(usePlayerStore.getState().hardware.soundcard).toBe(1);
    expect(useLegalStore.getState().stage).toBe('clear');
    // Repossession settles ARREARS; the principal itself is untouched.
    expect(useFinanceStore.getState().principal).toBe(5000);
  });

  it('is wiped for a new identity', () => {
    useFinanceStore.getState().borrow(5000);
    useGameStore.getState().hardReset();
    expect(useFinanceStore.getState().principal).toBe(0);
    expect(useFinanceStore.getState().creditRating).toBe(0);
  });
});

describe('financeStore — paying ahead never costs you time', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
    useFinanceStore.getState().tickFinance(1);
  });

  it('keeps the remainder of the running cycle when settling early', () => {
    const due = useFinanceStore.getState().dueTick;
    const payAt = due - 200;
    useGameStore.setState({ credits: 999_999 });

    expect(useFinanceStore.getState().payNow(payAt)).toBe(true);

    // The 200 ticks already paid for survive; a full cycle is added on top.
    expect(useFinanceStore.getState().dueTick).toBe(due + FinanceEngine.BILLING_PERIOD_TICKS);
    expect(
      FinanceEngine.ticksUntilDue(payAt, useFinanceStore.getState().dueTick),
    ).toBe(200 + FinanceEngine.BILLING_PERIOD_TICKS);
  });

  it('charges exactly one cycle for one payment, whenever it is made', () => {
    const rate = FinanceEngine.billFor(usePlayerStore.getState().hardware, 0, 0);
    useGameStore.setState({ credits: 999_999 });
    const before = useGameStore.getState().credits;
    useFinanceStore.getState().payNow(10);
    expect(useGameStore.getState().credits).toBe(before - rate);
  });

  it('stacks up to the cap and then refuses', () => {
    useGameStore.setState({ credits: 999_999 });
    for (let i = 0; i < FinanceEngine.MAX_PREPAID_CYCLES; i++) {
      expect(useFinanceStore.getState().payNow(10)).toBe(true);
    }
    const banked = useFinanceStore.getState().dueTick;
    const purse = useGameStore.getState().credits;

    expect(useFinanceStore.getState().payNow(10)).toBe(false);
    // A refused payment takes nothing and moves nothing.
    expect(useFinanceStore.getState().dueTick).toBe(banked);
    expect(useGameStore.getState().credits).toBe(purse);
  });

  it('lets the clock run down and then allows paying ahead again', () => {
    useGameStore.setState({ credits: 999_999 });
    for (let i = 0; i < FinanceEngine.MAX_PREPAID_CYCLES; i++) {
      useFinanceStore.getState().payNow(10);
    }
    expect(useFinanceStore.getState().payNow(10)).toBe(false);

    // Time passes; the banked cycles are consumed and the cap frees up.
    const later = useFinanceStore.getState().dueTick - FinanceEngine.BILLING_PERIOD_TICKS;
    expect(useFinanceStore.getState().payNow(later)).toBe(true);
  });

  it('does not prepay while in arrears — the late money comes first', () => {
    useGameStore.setState({ credits: 0 });
    useFinanceStore.getState().tickFinance(useFinanceStore.getState().dueTick);
    const late = useFinanceStore.getState().arrears;
    const due = useFinanceStore.getState().dueTick;
    expect(late).toBeGreaterThan(0);

    useGameStore.setState({ credits: 999_999 });
    expect(useFinanceStore.getState().payNow(due - 100)).toBe(true);

    // Arrears cleared, the schedule untouched — no cycle was bought.
    expect(useFinanceStore.getState().arrears).toBe(0);
    expect(useFinanceStore.getState().dueTick).toBe(due);
  });
});
