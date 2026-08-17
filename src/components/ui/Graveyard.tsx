import { ObituaryEngine, type Obituary } from '../../engine/ObituaryEngine';
import { EmptyState } from './EmptyState';
import { EthicsEngine } from '../../engine/EthicsEngine';

/**
 * The roster of your dead.
 *
 * One component, consumed by both surfaces that show it (the Start Menu, beside
 * the slot list where a player is already choosing between lives, and the trophy
 * case). Shared rather than duplicated for the Phase-5.20 reason: two surfaces
 * rendering the same data two ways drift, and this one is read at exactly the
 * moment a player is deciding whether the last run meant anything.
 *
 * Entries read as headstones rather than table rows, newest first. The honesty
 * mark is displayed plainly and withholds nothing (the soft-mark rule).
 */

const MARK_LABEL: Record<'assisted' | 'compromised', string> = {
  assisted: 'ASSISTED',
  compromised: 'COMPROMISED',
};

function dateOf(ms: number): string {
  try {
    return new Date(ms).toISOString().slice(0, 10);
  } catch {
    return '—';
  }
}

export function Graveyard({
  entries,
  /** Suppress the designed empty state where there is no room for it. */
  compactEmpty = false,
}: {
  entries: readonly Obituary[];
  compactEmpty?: boolean;
}) {
  if (entries.length === 0) {
    if (compactEmpty) {
      return (
        <div className="type-micro text-muted italic px-1 py-2">
          No headstones yet — this list outlives your saves.
        </div>
      );
    }
    return (
      <EmptyState
        glyph="trophy"
        title="NO HEADSTONES YET"
        body="Every identity that gets burned leaves a record here — what it did, how long it lasted, and who finally closed it. This list outlives your saves."
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {entries.map((o, i) => (
        <div
          key={`${o.handle}-${o.diedAt}-${i}`}
          className="border border-border bg-background p-2"
        >
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <span className="text-text tracking-widest">{o.handle}</span>
            <span className="type-micro text-muted tabular-nums">
              {dateOf(o.diedAt)} · {o.dayCount} day{o.dayCount === 1 ? '' : 's'} active
            </span>
          </div>

          <div className="type-micro text-danger mt-1 tracking-wider">
            † {o.cause}
          </div>

          <div className="type-micro text-muted mt-1">
            {ObituaryEngine.epitaph(o)}
          </div>

          <div className="flex items-center gap-3 mt-1.5 flex-wrap type-micro tabular-nums">
            <span className="text-muted">
              REP <span className="text-text">{o.rating}</span>
            </span>
            {/* What the scene thought of them. The headstone has stored the
                raw figure since the graveyard shipped and never showed it —
                and it stays unshown: a name is comparable between runs and a
                number is not, and #153's intent survives only while the digit
                does not appear. */}
            <span className="text-muted">
              KNOWN AS{' '}
              <span className="text-text">{EthicsEngine.rungFor(o.ethics)}</span>
            </span>
            <span className="text-muted">
              ¢<span className="text-accent">{o.credits.toLocaleString()}</span>
            </span>
            <span className="text-muted">
              HACKS <span className="text-text">{o.totalHacks}</span>
            </span>
            <span className="text-muted">
              ESCAPES <span className="text-text">{o.totalTraceEscapes}</span>
            </span>
            {o.closedBy && (
              <span className="text-danger">closed by {o.closedBy}</span>
            )}
            {o.mark && (
              <span
                className="text-trace-warm"
                title="This run used the previous owner's debug hooks. Recorded, never withheld."
              >
                · {MARK_LABEL[o.mark]}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
