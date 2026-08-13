import { useEffect, useMemo, useState } from 'react';

/**
 * `defrag` — 1996.
 *
 * The tool was genuinely useful and nobody remembers it for that. What a
 * generation remembers is the grid of coloured blocks shuffling toward order
 * for forty minutes: the first widely-seen picture of a computer *doing*
 * something, and still one of the most soothing.
 *
 * Blocks are laid out as a fixed grid and reassigned state on a timer, so the
 * settling reads as one process making progress rather than as noise. It
 * finishes at zero per cent, which was always the point.
 */

const COLS = 60;
const ROWS = 22;
const TOTAL = COLS * ROWS;

/** 0 unused · 1 fragmented · 2 contiguous · 3 reading · 4 system */
type Cell = 0 | 1 | 2 | 3 | 4;

const TONE: Record<Cell, string> = {
  0: 'transparent',
  1: 'rgb(var(--color-danger))',
  2: 'rgb(var(--color-primary))',
  3: 'rgb(var(--color-accent))',
  4: 'rgb(var(--color-vance))',
};

export function Defrag({ durationMs }: { durationMs: number }) {
  const initial = useMemo<Cell[]>(() => {
    // Deterministic-ish scatter: a believable disk is mostly used, patchily
    // fragmented, with a locked system region at the front.
    return Array.from({ length: TOTAL }, (_, i) => {
      if (i < 46) return 4;
      const n = (i * 2654435761) % 100;
      if (n < 18) return 0;
      if (n < 62) return 1;
      return 2;
    });
  }, []);

  const [cells, setCells] = useState<Cell[]>(initial);
  const [pct, setPct] = useState(44);
  const [head, setHead] = useState(46);

  useEffect(() => {
    const steps = 90;
    const every = (durationMs * 0.72) / steps;
    let step = 0;
    const id = window.setInterval(() => {
      step++;
      setCells((prev) => {
        const next = [...prev];
        // The head sweeps forward compacting as it goes: everything behind it
        // is contiguous, everything under it is being read.
        const from = 46 + Math.floor(((TOTAL - 46) * (step - 1)) / steps);
        const to = 46 + Math.floor(((TOTAL - 46) * step) / steps);
        for (let i = from; i < to && i < TOTAL; i++) {
          next[i] = next[i] === 0 ? 0 : 2;
        }
        for (let i = to; i < Math.min(to + 8, TOTAL); i++) next[i] = 3;
        return next;
      });
      setHead(46 + Math.floor(((TOTAL - 46) * step) / steps));
      setPct(Math.max(0, Math.round(44 * (1 - step / steps))));
      if (step >= steps) clearInterval(id);
    }, every);
    return () => clearInterval(id);
  }, [durationMs]);

  const done = pct === 0;

  return (
    <div
      className="fixed inset-0 z-[26000] pointer-events-none flex items-center justify-center font-mono"
      aria-hidden
      style={{ background: 'rgb(var(--color-background) / 0.94)', animation: 'fade-in 0.3s ease forwards' }}
    >
      <div className="border border-border bg-surface p-4 elev-raised max-w-[92vw]">
        <div className="flex items-baseline justify-between mb-3 type-micro tracking-[0.3em]">
          <span className="text-primary">DISK DEFRAGMENTER</span>
          <span className="text-muted">DRIVE 0 — /dev/gw0</span>
        </div>

        <div
          className="grid gap-[2px] border border-border-hot p-2 bg-background"
          style={{ gridTemplateColumns: `repeat(${COLS}, 6px)` }}
        >
          {cells.map((c, i) => (
            <div
              key={i}
              style={{
                width: 6,
                height: 8,
                background: TONE[c],
                border: c === 0 ? '1px solid rgb(var(--color-border))' : 'none',
                animation: i === head ? 'fx-block-settle 0.3s ease forwards' : undefined,
              }}
            />
          ))}
        </div>

        <div className="flex items-center justify-between mt-3 text-[10px] tracking-widest">
          <div className="flex items-center gap-3 text-muted">
            <span><span style={{ color: TONE[1] }}>■</span> fragmented</span>
            <span><span style={{ color: TONE[2] }}>■</span> contiguous</span>
            <span><span style={{ color: TONE[3] }}>■</span> reading</span>
            <span><span style={{ color: TONE[4] }}>■</span> system</span>
          </div>
          <span className={done ? 'text-primary' : 'text-accent'}>
            {pct}% FRAGMENTED
          </span>
        </div>

        {done && (
          <div className="mt-3 pt-3 border-t border-primary/40 text-[11px] leading-relaxed fade-in">
            <span className="text-primary tracking-widest">DEFRAGMENTATION COMPLETE</span>
            <div className="text-muted mt-1">
              0% fragmented. you do not have a spinning disk and you never did.
              <br />
              it was worth watching anyway. it always was.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
