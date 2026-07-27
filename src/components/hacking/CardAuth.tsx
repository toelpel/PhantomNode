import { useMemo, useRef, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { CardEngine, cellLabel } from '../../engine/CardEngine';
import { HackOverlay } from './HackOverlay';

/**
 * Card auth — the host asks for one cell, you answer it from the card you stole.
 *
 * An **auth-phase variant**, the shape BankWash and the LAN already use: no new
 * `HackPhase` member. A host flagged for card auth presents a challenge instead
 * of the ordinary cracker; with no card at all `HackSession` never mounts this and
 * the cracker runs, so a card-auth host is never a wall.
 *
 * A miss costs trace and **re-challenges** rather than failing the breach — wrong
 * moves cost, they don't kill (§8a.4). The card is not consumed and does not
 * rotate: it works while you hold it.
 */

/** Trace charged for a cell you cannot answer. */
const MISS_COST = 6;

export function CardAuth() {
  const session = useNetworkStore((s) => s.session);
  const setPhase = useNetworkStore((s) => s.setPhase);
  const bumpTrace = useNetworkStore((s) => s.bumpTrace);
  const worldSeed = useNetworkStore((s) => s.worldSeed);
  const vault = usePlayerStore((s) => s.vault);

  const target = session ? getServerById(session.targetServerId) : null;

  /** The best card held for this host's owner, if any. */
  const card = useMemo(
    () =>
      [...vault]
        .filter((a) => a.kind === 'code_card' && !a.used && a.identityId)
        .sort((a, b) => (b.cardCoverage ?? 0) - (a.cardCoverage ?? 0))[0],
    [vault],
  );

  const [attempt, setAttempt] = useState(0);
  const [misses, setMisses] = useState(0);
  const doneRef = useRef(false);

  if (!target || !card || !card.identityId) return null;

  const cell = CardEngine.challengeFor(target.id, attempt);
  const coverage = card.cardCoverage ?? 0;
  const readable = CardEngine.canRead(card.identityId, coverage, cell);
  const code = readable
    ? CardEngine.cellFor(card.identityId, worldSeed, cell)
    : null;

  const answer = () => {
    if (doneRef.current) return;
    if (!readable) {
      // The cell you don't have. Costs trace and asks for another one — the card
      // is not consumed and the breach is not over.
      setMisses((n) => n + 1);
      setAttempt((n) => n + 1);
      bumpTrace(MISS_COST);
      SoundEngine.traceWarning();
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'CELL NOT ON YOUR COPY',
        body: `${cellLabel(cell)} is one of the holes in ${card.cardOwnerName}'s card. It asked again — trace +${MISS_COST}%.`,
        ttl: 3500,
      });
      return;
    }
    doneRef.current = true;
    SoundEngine.passwordChar();
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'CARD ACCEPTED',
      body: `${cellLabel(cell)} → ${code}. ${target.name} took ${card.cardOwnerName} for staff.`,
      ttl: 4000,
    });
    setPhase('access');
  };

  return (
    <HackOverlay
      title="CARD AUTHENTICATION"
      subtitle={
        <>
          {target.name} wants a cell from{' '}
          <span className="text-primary">{card.cardOwnerName}</span>&apos;s card ·{' '}
          <span className={coverage >= 1 ? 'text-primary' : 'text-trace-warm'}>
            {CardEngine.coveragePct(coverage)}% legible
          </span>
          {misses > 0 && (
            <span className="text-danger"> · {misses} cell{misses === 1 ? '' : 's'} missing so far</span>
          )}
        </>
      }
      footer={
        <div className="text-[10px] text-muted tracking-widest">
          The card is not spent and does not rotate. A cell you do not hold costs
          trace and it asks for another — never the breach.
        </div>
      }
    >
      <div className="flex flex-col items-center gap-4 py-4">
        <div className="text-[10px] tracking-[0.4em] text-muted">CHALLENGE</div>
        <div className="type-display-xl text-accent tabular-nums">
          {cellLabel(cell)}
        </div>

        <div className="border border-border bg-background px-6 py-3 text-center min-w-[220px]">
          <div className="text-[10px] tracking-[0.3em] text-muted mb-1">
            YOUR CARD READS
          </div>
          <div
            className={
              readable
                ? 'type-display-l text-primary tabular-nums tracking-[0.3em]'
                : 'type-display-l text-danger tracking-[0.2em]'
            }
          >
            {readable ? code : '· · ·'}
          </div>
          {!readable && (
            <div className="text-[9px] text-danger mt-1 tracking-widest">
              that row did not survive the capture
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={answer}
          className={[
            'tap px-4 py-2 border text-[11px] tracking-[0.3em]',
            readable
              ? 'border-primary text-primary hover:bg-primary hover:text-background'
              : 'border-danger text-danger hover:bg-danger hover:text-background',
          ].join(' ')}
        >
          {readable ? '⏎ SUBMIT CODE' : '✕ CANNOT ANSWER — ASK AGAIN'}
        </button>
      </div>
    </HackOverlay>
  );
}
