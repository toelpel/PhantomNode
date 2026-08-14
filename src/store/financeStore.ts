import { create } from 'zustand';
import { FinanceEngine } from '../engine/FinanceEngine';
import { SoundEngine } from '../engine/SoundEngine';
import { LoadoutEngine } from '../engine/LoadoutEngine';
import { useGameStore } from './gameStore';
import { usePlayerStore, DEFAULT_HARDWARE } from './playerStore';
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
 * A charge that cannot be covered carries as arrears; one cycle of grace
 * later, creditors take the board apart one part at a time (#303).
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
  /**
   * Consecutive cycles the debt has stood. Creditors come once it passes
   * `GRACE_CYCLES` — one bad job is survivable, a pattern is not.
   */
  missedCycles: number;
  /**
   * Outstanding borrowed principal. Separate from `arrears` on purpose:
   * arrears are OVERDUE and drive repossession, principal is merely CARRIED.
   * Taking a loan must not read as a missed payment.
   */
  principal: number;
  /**
   * The bank's view of you — the high-water mark of your reputation, which
   * never falls. Ratcheted on every tick from playerStore.rating.
   */
  creditRating: number;

  /** Draw against the credit limit. Returns success. */
  borrow: (amount: number) => boolean;
  /** Repay principal, in part or in full. Returns the amount actually repaid. */
  repay: (amount: number) => number;
  /** Advance the clock to `tick`: schedule, warn, or charge. */
  tickFinance: (tick: number) => void;
  /** Settle the current bill early, plus anything outstanding. Returns success. */
  payNow: (tick: number) => boolean;
  /** Creditors take one part against the debt. Past grace only. */
  repossess: () => void;
  /** Wipe the clock (new identity). */
  reset: () => void;
}

const CLEAR = {
  dueTick: 0,
  arrears: 0,
  warned: false,
  missedCycles: 0,
  principal: 0,
  creditRating: 0,
};

/** Player-facing names for the board's parts, used in the seizure notices. */
const AXIS_LABEL: Record<keyof import('../types/player').PlayerHardware, string> = {
  cpuSlots: 'CPU slot',
  cpuLevel: 'CPU tier',
  ramGb: 'memory',
  modemSpeed: 'modem',
  encryption: 'encryption module',
  scanner: 'network scanner',
  sensor: 'traffic monitor',
  gpu: 'GPU',
  soundcard: 'sound card',
  motion: 'motion sensor',
};

/**
 * What the yard would take next, named — so the threat in the warning notice is
 * specific. A risk you can weigh is not the same as a risk you are dealt.
 *
 * `null` once the board is stripped to stock. Callers must branch on it rather
 * than printing a placeholder: "the yard takes one part per cycle · next to go:
 * nothing" is technically true and reads as a contradiction, which is the same
 * defect class as a readout calling a sum overdue that mostly is not.
 */
export function nextPartLabel(): string | null {
  const axis = FinanceEngine.nextRepossessionAxis(
    usePlayerStore.getState().hardware,
    DEFAULT_HARDWARE,
  );
  return axis === null ? null : AXIS_LABEL[axis];
}

export const useFinanceStore = create<FinanceState>((set, get) => ({
  ...CLEAR,

  tickFinance: (tick) => {
    const s = get();

    // The bank's memory, ratcheted. Done here rather than by hooking every
    // call site that moves reputation: one place, and it cannot be forgotten
    // by a future caller that raises rating some new way.
    const ratcheted = FinanceEngine.ratchetCreditRating(
      s.creditRating,
      usePlayerStore.getState().rating,
    );
    if (ratcheted !== s.creditRating) set({ creditRating: ratcheted });

    // Unscheduled: a new identity, or a save written before this feature
    // existed. Schedule forward from now rather than backdating, so nobody is
    // charged for the time before the meter was installed.
    if (s.dueTick === 0) {
      set({ dueTick: FinanceEngine.nextDueTick(tick), warned: false });
      return;
    }

    if (!s.warned && FinanceEngine.isInWarnWindow(tick, s.dueTick)) {
      const due = FinanceEngine.billFor(usePlayerStore.getState().hardware, s.principal, s.arrears);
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
      const owed = FinanceEngine.billFor(usePlayerStore.getState().hardware, s.principal, s.arrears);
      const paid = useGameStore.getState().deductCredits(owed);

      // All-or-nothing rather than taking what is there. Draining a player to
      // exactly zero AND leaving them in debt removes their ability to act on
      // it — they cannot even buy in order to sell. Leaving the balance intact
      // keeps the recovery move available, which matters more here than
      // realism.
      const missed = paid ? 0 : s.missedCycles + 1;
      set({
        dueTick: FinanceEngine.nextDueTick(tick),
        arrears: paid ? 0 : owed,
        warned: false,
        missedCycles: missed,
      });

      if (!paid) {
        SoundEngine.traceWarning();
        const grace = missed <= FinanceEngine.GRACE_CYCLES;
        useGameStore.getState().addMail({
          from: 'Off-Shore Hosting (billing)',
          subject: `[OVERDUE] ¢${owed.toLocaleString()} unpaid`,
          body: grace
            ? `The scheduled charge could not be taken — the account did not cover it.\n\nOutstanding: ¢${owed.toLocaleString()}\n\nThe amount carries to the next cycle. Settle it before then. We would rather be paid than take the hardware back — but we will take the hardware back.\n\nNext to go: ${nextPartLabel()}.`
            : `Second cycle unpaid. Recovery is now with the yard.\n\nOutstanding: ¢${owed.toLocaleString()}\n\nThey take one part per cycle until the account clears, starting with whatever is worth least to you.`,
          read: false,
          faction: 'neutral',
        });
        useUIStore.getState().pushToast({
          kind: 'warning',
          title: grace ? 'PAYMENT MISSED' : 'DEFAULT',
          body: grace
            ? `¢${owed.toLocaleString()} outstanding. ${nextPartLabel() ? `Settle it this cycle or they take ${nextPartLabel()}.` : 'Nothing left to take — it just stands.'}`
            : `¢${owed.toLocaleString()} outstanding. The yard is taking parts.`,
          ttl: 7000,
        });

        // Past grace: they take something. One part per cycle, so a deep hole
        // is dug out of over several cycles rather than in a single blow — and
        // the player keeps a machine that still works the whole way down.
        if (!grace) get().repossess();
      }
    }
  },

  /**
   * Draw against the limit. The money lands on the balance immediately; what
   * it costs shows up as interest folded into every subsequent bill, so a loan
   * is felt as a raised running cost rather than as a second deadline.
   *
   * Refused rather than clamped when it exceeds the headroom: silently handing
   * over less than was asked for is the kind of thing a player discovers three
   * cycles later, from the interest.
   */
  borrow: (amount) => {
    const s = get();
    const want = Math.floor(amount);
    if (want <= 0) return false;
    if (want > FinanceEngine.borrowableNow(s.creditRating, s.principal)) return false;

    const nextPrincipal = s.principal + want;
    const wasRate = FinanceEngine.rateFor(s.principal);
    const nowRate = FinanceEngine.rateFor(nextPrincipal);

    set({ principal: nextPrincipal });
    useGameStore.getState().addCredits(want);
    useGameStore.getState().addMail({
      from: 'Off-Shore Hosting (credit)',
      subject: `[CREDIT] ¢${want.toLocaleString()} advanced`,
      body:
        `Drawn against your standing. The principal is not on a deadline — the interest is, and it rides the same cycle as your rack charge.\n\n` +
        `Advanced: ¢${want.toLocaleString()}\n` +
        `Principal now: ¢${nextPrincipal.toLocaleString()}\n` +
        `Rate: ${(nowRate * 100).toFixed(1)}% per cycle (¢${FinanceEngine.interestFor(nextPrincipal).toLocaleString()} added to each bill)\n` +
        (nowRate > wasRate
          ? `\nNote: this draw moved the WHOLE balance into a worse tier. The rate applies to everything you carry, not only to the new money.\n`
          : '') +
        `\nRepay whenever you like. We do not charge for settling early.`,
      read: false,
      faction: 'neutral',
    });
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'CREDIT ADVANCED',
      body: `¢${want.toLocaleString()} · ${(nowRate * 100).toFixed(1)}%/cycle · bill +¢${FinanceEngine.interestFor(nextPrincipal).toLocaleString()}.`,
      ttl: 6000,
    });
    return true;
  },

  /**
   * Repay principal. Takes what the balance can actually cover rather than
   * refusing outright — unlike borrowing, a partial repayment is exactly what
   * the player asked for and leaves them no worse informed.
   */
  repay: (amount) => {
    const s = get();
    const want = Math.min(Math.floor(amount), s.principal, useGameStore.getState().credits);
    if (want <= 0) return 0;
    if (!useGameStore.getState().deductCredits(want)) return 0;

    const left = s.principal - want;
    set({ principal: left });
    useUIStore.getState().pushToast({
      kind: 'success',
      title: left === 0 ? 'LOAN CLEARED' : 'PRINCIPAL REDUCED',
      body:
        left === 0
          ? `¢${want.toLocaleString()} repaid. Nothing outstanding.`
          : `¢${want.toLocaleString()} repaid · ¢${left.toLocaleString()} left · bill now +¢${FinanceEngine.interestFor(left).toLocaleString()}/cycle.`,
      ttl: 5000,
    });
    return want;
  },

  /**
   * Creditors take one part and knock its used value off the debt.
   *
   * Deliberately NOT routed through the legal ladder: debt is not a crime, and
   * putting arrears through warned→fined→raid would conflate a yard with the
   * Federal Cyber-Crimes Unit. The two run independently and can both be live.
   */
  repossess: () => {
    const player = usePlayerStore.getState();
    const axis = FinanceEngine.nextRepossessionAxis(player.hardware, DEFAULT_HARDWARE);
    if (axis === null) {
      // Already stripped to the stock board. They cannot take the machine
      // itself — a gateway that cannot hack is a fail state, and default is
      // meant to be a setback. The debt simply stands.
      return;
    }

    const before = player.hardware[axis];
    const next = FinanceEngine.downgraded(player.hardware, axis, DEFAULT_HARDWARE);
    usePlayerStore.setState({ hardware: next });

    // Value the part by what it costs to buy back, read from the SAME pricing
    // authority the shop uses — asked after the downgrade, so it is exactly the
    // price of the level that was taken. One pricing authority, per the resale
    // lesson in Phase 5.20.
    const settled = FinanceEngine.settlementFor(
      usePlayerStore.getState().hardwareUpgradeCost(axis),
    );
    const owed = get().arrears;
    const remaining = Math.max(0, owed - settled);
    // A part is rarely worth exactly what is owed, and the first version simply
    // swallowed the difference — a ¢1,320 sound card taken against a ¢570 debt,
    // with nothing handed back. That is not recovery, it is confiscation, and
    // the seizure notice already promises otherwise ("credited ¢N / still
    // outstanding ¢M"). The surplus is returned.
    //
    // It does open a distressed-liquidation route — default on purpose to turn
    // hardware into cash — but at a 45% haircut on a part you then have to
    // re-buy at full price, that is a bad trade taken deliberately rather than
    // an exploit. Being able to sell your way out of a hole you dug is the
    // correct shape for this mechanic.
    const surplus = Math.max(0, settled - owed);
    if (surplus > 0) useGameStore.getState().addCredits(surplus);
    set({ arrears: remaining, missedCycles: remaining === 0 ? 0 : get().missedCycles });

    // A kit that no longer fits the board must be folded down, or the player is
    // left holding a loadout the machine cannot run. `normalize` already exists
    // for exactly this and is what dropped instruments when they stopped
    // taking slots.
    const p = usePlayerStore.getState();
    if (p.pendingLoadout) {
      usePlayerStore.setState({
        pendingLoadout: LoadoutEngine.normalize(p.pendingLoadout, p.software, p.hardware),
      });
    }

    SoundEngine.gatewaySeized();
    useGameStore.getState().addMail({
      from: 'Off-Shore Hosting (recovery)',
      subject: `[SEIZED] ${AXIS_LABEL[axis]} removed from the board`,
      body:
        `A recovery agent attended the rack and removed one item against the outstanding balance.\n\n` +
        `Taken: ${AXIS_LABEL[axis]} (${before} → ${next[axis]})\n` +
        `Credited: ¢${settled.toLocaleString()}\n` +
        `Still outstanding: ¢${remaining.toLocaleString()}\n` +
        (surplus > 0 ? `Returned to you: ¢${surplus.toLocaleString()}\n` : '') +
        `\nWe sell used, so this clears less than it cost you. Buy it back whenever you like — at the shop price.`,
      read: false,
      faction: 'neutral',
    });
    useUIStore.getState().pushToast({
      kind: 'warning',
      title: 'HARDWARE SEIZED',
      body:
        `${AXIS_LABEL[axis]} taken · ¢${settled.toLocaleString()} off the debt · ` +
        (surplus > 0 ? `¢${surplus.toLocaleString()} returned.` : `¢${remaining.toLocaleString()} left.`),
      ttl: 8000,
    });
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

    // Paying ahead EXTENDS the due date rather than restarting it from now.
    // Resetting to `tick + period` silently burned whatever was left of the
    // running cycle, so settling at 3,800 of 4,000 threw away 200 ticks you
    // had already paid for — a straight penalty on the prudence this mechanic
    // is supposed to reward.
    if (!FinanceEngine.canPrepay(tick, s.dueTick)) return false;

    const owed = FinanceEngine.billFor(usePlayerStore.getState().hardware, s.principal, 0);
    if (!useGameStore.getState().deductCredits(owed)) return false;
    const dueTick = FinanceEngine.extendedDueTick(s.dueTick);
    set({ dueTick, warned: false });
    const ahead = FinanceEngine.cyclesPrepaid(tick, dueTick);
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'GATEWAY PAID',
      body:
        `¢${owed.toLocaleString()} settled · next charge in ${FinanceEngine.ticksUntilDue(tick, dueTick)}t` +
        (ahead > 0 ? ` · ${ahead} cycle${ahead === 1 ? '' : 's'} paid ahead.` : '.'),
      ttl: 4000,
    });
    return true;
  },

  reset: () => set({ ...CLEAR }),
}));
