import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { EmptyState } from '../ui/EmptyState';
import { FinanceEngine } from '../../engine/FinanceEngine';
import { useFinanceStore, nextPartLabel } from '../../store/financeStore';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';

/**
 * The economy's one home (#305).
 *
 * Until this existed the picture was scattered — a running cost in the
 * taskbar, a debt figure quoted at the moment of borrowing, an arrears state
 * only visible as a red readout. This is a reading instrument first: every
 * decision it hosts already existed, so the work is presentation.
 *
 * Credit management lives HERE rather than in the shop, where slice 3 parked
 * it to keep `borrow`/`repay` reachable. The shop now quotes what a purchase
 * does to the running cost; the money itself is arranged here.
 */

/** Draw sizes. Round numbers a player can reason about, not a slider. */
const BORROW_STEPS = [5000, 15000, 40000];

/** One labelled figure. Debt is never styled as income — the roles hold. */
function Line({
  label,
  value,
  tone = 'idle',
  title,
}: {
  label: string;
  value: string;
  tone?: 'idle' | 'money' | 'warn' | 'danger';
  title?: string;
}) {
  const toneCls =
    tone === 'danger'
      ? 'text-danger'
      : tone === 'warn'
        ? 'text-trace-warm'
        : tone === 'money'
          ? 'text-accent'
          : 'text-text';
  return (
    <div className="flex justify-between gap-3" title={title}>
      <span className="text-muted">{label}</span>
      <span className={`${toneCls} tabular-nums text-right`}>{value}</span>
    </div>
  );
}

export function Finance() {
  const credits = useGameStore((s) => s.credits);
  const tick = useGameStore((s) => s.clock.tick);
  const hardware = usePlayerStore((s) => s.hardware);
  const rating = usePlayerStore((s) => s.rating);

  const principal = useFinanceStore((s) => s.principal);
  const arrears = useFinanceStore((s) => s.arrears);
  const dueTick = useFinanceStore((s) => s.dueTick);
  const missedCycles = useFinanceStore((s) => s.missedCycles);
  const creditRating = useFinanceStore((s) => s.creditRating);

  const upkeep = FinanceEngine.upkeepFor(hardware);
  const interest = FinanceEngine.interestFor(principal);
  const nextBill = FinanceEngine.billFor(hardware, principal, arrears);
  const ticksToBill = FinanceEngine.ticksUntilDue(tick, dueTick);
  const limit = FinanceEngine.creditLimit(creditRating);
  const borrowable = FinanceEngine.borrowableNow(creditRating, principal);
  const prepaid = FinanceEngine.cyclesPrepaid(tick, dueTick);
  const canPrepay = dueTick !== 0 && FinanceEngine.canPrepay(tick, dueTick);
  const inGrace = arrears > 0 && missedCycles <= FinanceEngine.GRACE_CYCLES;
  const inDefault = arrears > 0 && missedCycles > FinanceEngine.GRACE_CYCLES;

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <AppHeader title="Finances">
        <HeaderPill tone={arrears > 0 ? 'danger' : 'muted'}>
          {inDefault ? 'IN DEFAULT' : inGrace ? 'OVERDUE' : 'IN GOOD ORDER'}
        </HeaderPill>
      </AppHeader>

      <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-3 [&>section]:shrink-0">
        {/* ── The charge ─────────────────────────────────────────────── */}
        <section className="border border-border bg-background p-2 space-y-1">
          <div className="text-primary tracking-widest type-micro mb-1">NEXT CHARGE</div>
          <Line
            label="Rack + hardware"
            value={`¢${upkeep.toLocaleString()}`}
            title="Scales with what is installed in the board. The shop quotes each part's share before you buy it."
          />
          {principal > 0 && (
            <Line
              label={`Interest on ¢${principal.toLocaleString()}`}
              value={`¢${interest.toLocaleString()}`}
              tone="warn"
              title={`${(FinanceEngine.rateFor(principal) * 100).toFixed(1)}% per cycle on the whole outstanding balance.`}
            />
          )}
          {arrears > 0 && (
            <Line
              label="Carried from last cycle"
              value={`¢${arrears.toLocaleString()}`}
              tone="danger"
            />
          )}
          <div className="border-t border-border mt-1 pt-1">
            <Line
              label={dueTick === 0 ? 'Due' : `Due in ${ticksToBill}t`}
              value={`¢${nextBill.toLocaleString()}`}
              tone={arrears > 0 ? 'danger' : 'idle'}
            />
            {prepaid > 0 && (
              <Line
                label="Paid ahead"
                value={`${prepaid} cycle${prepaid === 1 ? '' : 's'}`}
                tone="money"
                title="Cycles already bought. Paying early adds to the time you hold rather than replacing it."
              />
            )}
          </div>
          <div className="flex justify-end gap-1 pt-1">
            <button
              type="button"
              disabled={
                dueTick === 0 ||
                (arrears === 0 && !canPrepay) ||
                credits < (arrears > 0 ? arrears : FinanceEngine.billFor(hardware, principal, 0))
              }
              onClick={() => useFinanceStore.getState().payNow(tick)}
              className={[
                'px-2 py-0.5 border text-[10px] tracking-widest',
                dueTick !== 0 &&
                (arrears > 0 || canPrepay) &&
                credits >= (arrears > 0 ? arrears : FinanceEngine.billFor(hardware, principal, 0))
                  ? 'border-primary text-primary hover:bg-primary hover:text-background'
                  : 'border-border text-border-hot cursor-not-allowed',
              ].join(' ')}
              title={
                arrears > 0
                  ? `Settle the ¢${arrears.toLocaleString()} that is late. The next charge stays on its own schedule.`
                  : canPrepay
                    ? `Buy another cycle. It is ADDED to the ${ticksToBill}t you already hold — paying early never costs you time.`
                    : `Already ${FinanceEngine.MAX_PREPAID_CYCLES} cycles paid ahead. Spend it on the rig instead.`
              }
            >
              {arrears > 0 ? 'CLEAR ARREARS' : prepaid > 0 ? 'PAY AHEAD' : 'PAY NOW'}
            </button>
          </div>
        </section>

        {/* ── Standing with the yard ─────────────────────────────────── */}
        {arrears > 0 && (
          <section className="border border-danger bg-background p-2 space-y-1">
            <div className="text-danger tracking-widest type-micro mb-1">
              {inDefault ? 'RECOVERY IN PROGRESS' : 'ONE CYCLE OF GRACE'}
            </div>
            <p className="text-muted leading-snug">
              {nextPartLabel() === null
                ? 'The board is already stripped to stock — there is nothing left worth taking, so the balance simply stands until you clear it.'
                : inDefault
                  ? `The yard takes one part per cycle until the account clears. Next to go: ${nextPartLabel()}.`
                  : `Settle before the next charge or a recovery agent attends the rack. First to go: ${nextPartLabel()}.`}
            </p>
            <Line
              label="Cycles unpaid"
              value={`${missedCycles}`}
              tone={inDefault ? 'danger' : 'warn'}
            />
          </section>
        )}

        {/* ── Credit ──────────────────────────────────────────────────── */}
        <section className="border border-border bg-background p-2 space-y-1">
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-primary tracking-widest type-micro">CREDIT LINE</span>
            <span className="type-micro text-muted">
              standing {creditRating}
              {creditRating > rating ? ` · best of ${rating} now` : ''}
            </span>
          </div>
          <Line
            label="Limit"
            value={`¢${limit.toLocaleString()}`}
            title="The bank remembers your best reputation, not your current one — it never falls."
          />
          <Line
            label="Outstanding"
            value={
              principal > 0
                ? `¢${principal.toLocaleString()} at ${(FinanceEngine.rateFor(principal) * 100).toFixed(1)}%/cycle`
                : 'nothing borrowed'
            }
            tone={principal > 0 ? 'warn' : 'idle'}
          />
          <Line label="Available" value={`¢${borrowable.toLocaleString()}`} tone="money" />

          <div className="flex justify-end gap-1 pt-1 flex-wrap">
            {BORROW_STEPS.map((amount) => (
              <button
                key={amount}
                type="button"
                disabled={amount > borrowable}
                onClick={() => useFinanceStore.getState().borrow(amount)}
                className={[
                  'px-2 py-0.5 border text-[10px] tracking-widest',
                  amount <= borrowable
                    ? 'border-accent text-accent hover:bg-accent hover:text-background'
                    : 'border-border text-border-hot cursor-not-allowed',
                ].join(' ')}
                title={
                  amount > borrowable
                    ? 'Beyond your credit line. Raise your reputation, or repay what you carry.'
                    : `Draw ¢${amount.toLocaleString()}. The rate on the WHOLE balance becomes ${(FinanceEngine.rateFor(principal + amount) * 100).toFixed(1)}% per cycle — ¢${FinanceEngine.interestFor(principal + amount).toLocaleString()} on every bill until it is repaid.`
                }
              >
                BORROW ¢{(amount / 1000).toFixed(0)}k
              </button>
            ))}
            <button
              type="button"
              disabled={principal <= 0 || credits <= 0}
              onClick={() => useFinanceStore.getState().repay(Math.min(principal, credits))}
              className={[
                'px-2 py-0.5 border text-[10px] tracking-widest',
                principal > 0 && credits > 0
                  ? 'border-primary text-primary hover:bg-primary hover:text-background'
                  : 'border-border text-border-hot cursor-not-allowed',
              ].join(' ')}
              title={
                principal <= 0
                  ? 'Nothing outstanding.'
                  : `Repay ¢${Math.min(principal, credits).toLocaleString()} — everything the balance covers. Settling early costs nothing extra.`
              }
            >
              REPAY
            </button>
          </div>
        </section>

        {/* The screen most players see most: solvent, unborrowed, nothing due
            for a while. A designed state rather than three zeroes. */}
        {principal === 0 && arrears === 0 && (
          // Takes the space LEFT OVER, not the container's full height: as a
          // bare `h-full` child it was pushed down by the two sections above it
          // and its sentence and button were clipped off the bottom.
          <div className="flex-1 min-h-[250px]">
          <EmptyState
            glyph="vault"
            title="NOTHING OWED"
            body="The rack is paid up and you carry no debt. Credit is here for when a part costs more than you have — it raises every bill until you clear it."
            action={{ label: 'OPEN GATEWAY HARDWARE', app: 'hardware' }}
          />
          </div>
        )}
      </div>

      <div className="border-t border-border pt-2 mt-2 type-micro text-muted shrink-0 flex justify-between">
        <span>ON HAND</span>
        <span className="text-accent tabular-nums">¢{credits.toLocaleString()}</span>
      </div>
    </div>
  );
}
