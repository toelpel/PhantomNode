import { create } from 'zustand';
import { FinanceEngine } from '../engine/FinanceEngine';
import { SoundEngine } from '../engine/SoundEngine';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import { useUIStore } from './uiStore';

/**
 * The upkeep clock's live state (see FinanceEngine). Running a gateway costs
 * credits on a cycle, the bill announces itself a beat before it lands, and it
 * is taken from the balance when it falls due.
 *
 * Shaped after `legalStore`, which is this project's established form for a
 * small domain with a state machine on ticks: a flat state object, a tick
 * function advancing it, actions returning `boolean` for "did that work", and a
 * `reset()` for a new identity. Credits live in `gameStore` and hardware in
 * `playerStore`, so this reaches into both — exactly as legalStore reaches in
 * for `payFine` and `addConviction`.
 *
 * Persisted per identity, so a due date cannot be dodged by quitting.
 *
 * Slice #302 records arrears and stops there. What happens when they are left
 * unpaid — repossession — is #303.
 */
export interface FinanceState {
  /**
   * Tick the next bill falls due. `0` means "not scheduled yet", which is the
   * state a new game and a pre-finance save both load in; the first tick
   * schedules it forward. That is what keeps an old save from arriving
   * instantly overdue.
   */
  dueTick: number;
  /** Credits owed from bills that could not be covered. */
  arrears: number;
  /** One-shot per cycle, so the warning does not repeat every tick. */
  warned: boolean;

  /** Advance the clock to `tick`: schedule, warn, or charge. */
  tickFinance: (tick: number) => void;
  /** Settle the current bill early, plus anything outstanding. Returns success. */
  payNow: (tick: number) => boolean;
  /** Wipe the clock (new identity). */
  reset: () => void;
}

const CLEAR = {
  dueTick: 0,
  arrears: 0,
  warned: false,
};

export const useFinanceStore = create<FinanceState>((set, get) => ({
  ...CLEAR,

  tickFinance: (tick) => {
    const s = get();

    // Unscheduled: a new identity, or a save written before this feature
    // existed. Schedule forward from now rather than backdating, so nobody is
    // charged for the time before the meter was installed.
    if (s.dueTick === 0) {
      set({ dueTick: FinanceEngine.nextDueTick(tick), warned: false });
      return;
    }

    if (!s.warned && FinanceEngine.isInWarnWindow(tick, s.dueTick)) {
      const due = FinanceEngine.upkeepFor(usePlayerStore.getState().hardware) + s.arrears;
      set({ warned: true });
      SoundEngine.auditPulse();
      useGameStore.getState().addMail({
        from: 'Off-Shore Hosting (billing)',
        subject: `[INVOICE] ¢${due.toLocaleString()} due on this gateway`,
        body: `Scheduled charge for the rack your gateway occupies, plus power and transit.\n\nAmount: ¢${due.toLocaleString()}\nDue in: ${FinanceEngine.ticksUntilDue(tick, s.dueTick)} ticks\n\nThe charge scales with what is installed in the board. Settle it from the taskbar, or it will be taken automatically when it falls due.`,
        read: false,
        faction: 'neutral',
      });
      useUIStore.getState().pushToast({
        kind: 'info',
        title: 'INVOICE DUE',
        body: `¢${due.toLocaleString()} for the gateway, in ${FinanceEngine.ticksUntilDue(tick, s.dueTick)}t.`,
        ttl: 6000,
      });
      return;
    }

    if (tick >= s.dueTick) {
      const owed = FinanceEngine.upkeepFor(usePlayerStore.getState().hardware) + s.arrears;
      const paid = useGameStore.getState().deductCredits(owed);

      // All-or-nothing rather than taking what is there. Draining a player to
      // exactly zero AND leaving them in debt removes their ability to act on
      // it — they cannot even buy in order to sell. Leaving the balance intact
      // keeps the recovery move available, which matters more here than
      // realism.
      set({
        dueTick: FinanceEngine.nextDueTick(tick),
        arrears: paid ? 0 : owed,
        warned: false,
      });

      if (!paid) {
        SoundEngine.traceWarning();
        useGameStore.getState().addMail({
          from: 'Off-Shore Hosting (billing)',
          subject: `[OVERDUE] ¢${owed.toLocaleString()} unpaid`,
          body: `The scheduled charge could not be taken — the account did not cover it.\n\nOutstanding: ¢${owed.toLocaleString()}\n\nThe amount carries to the next cycle. We would rather be paid than take the hardware back.`,
          read: false,
          faction: 'neutral',
        });
        useUIStore.getState().pushToast({
          kind: 'warning',
          title: 'PAYMENT MISSED',
          body: `¢${owed.toLocaleString()} outstanding. It carries to the next cycle.`,
          ttl: 7000,
        });
      }
    }
  },

  /**
   * Settle what is owed RIGHT NOW — two clean cases rather than one blended
   * one, so the figure on the readout is always the figure the click costs.
   *
   * In arrears, that is the arrears alone: the coming cycle is not late yet and
   * charging for it here would let the taskbar call a sum "overdue" that mostly
   * is not. Clear of arrears, it prepays the coming cycle and reschedules.
   */
  payNow: (tick) => {
    const s = get();
    if (s.dueTick === 0) return false;

    if (s.arrears > 0) {
      if (!useGameStore.getState().deductCredits(s.arrears)) return false;
      const cleared = s.arrears;
      set({ arrears: 0 }); // the next bill stays on its own schedule
      useUIStore.getState().pushToast({
        kind: 'success',
        title: 'ARREARS CLEARED',
        body: `¢${cleared.toLocaleString()} settled. The next charge is still on schedule.`,
        ttl: 4000,
      });
      return true;
    }

    const owed = FinanceEngine.upkeepFor(usePlayerStore.getState().hardware);
    if (!useGameStore.getState().deductCredits(owed)) return false;
    set({ dueTick: FinanceEngine.nextDueTick(tick), warned: false });
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'GATEWAY PAID',
      body: `¢${owed.toLocaleString()} settled. Next charge in ${FinanceEngine.BILLING_PERIOD_TICKS}t.`,
      ttl: 4000,
    });
    return true;
  },

  reset: () => set({ ...CLEAR }),
}));
