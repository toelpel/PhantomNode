import { useEggStore } from '../../store/eggStore';
import { SHELL_EGGS } from '../../data/shellEggs';
import type { ShellEggDef } from '../../types/shellEgg';
import { BarMeter } from '../ui/Meter';
import { EmptyState } from '../ui/EmptyState';

/**
 * The shell's own responses — the third tab of the trophy case.
 *
 * Deliberately a DIFFERENT screen from the debug-hook board next to it, and
 * the difference is the point. His hooks are amber, redacted per entry, priced,
 * and resented by somebody. These came with the operating system, from people
 * the story never names; they are green, open, free, and about half of them are
 * sitting in Tab-completion right now.
 *
 * Which is exactly why undiscovered ones are NOT drawn as black boxes. The hook
 * board redacts because his codes are genuinely unguessable and he said in
 * fiction that he liked them that way. A grid of nine-block redactions over
 * `sl` and `fortune` would be a lie the shell contradicts on the next keypress
 * — so the count lives in the header, the footer says how many of the missing
 * ones Tab can reach, and the grid holds only what the player has actually
 * found. A collection, filling up, rather than a checklist with holes in it.
 */

function Card({ egg }: { egg: ShellEggDef }) {
  return (
    <div className="border border-primary bg-primary-ghost/20 elev-flat p-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-primary tracking-widest truncate">{egg.trigger}</span>
        <span className="text-[9px] tracking-widest shrink-0 text-muted">
          {egg.discoverable ? 'LISTED' : 'UNLISTED'}
        </span>
      </div>
      <div className="text-[10px] text-text/90 leading-snug mt-1">{egg.summary}</div>
      <div className="text-[10px] text-muted/70 mt-1.5 tracking-wide">
        {egg.origin.game} · {egg.origin.year} · {egg.origin.studio}
      </div>
      <div className="text-[10px] text-muted leading-relaxed mt-1">{egg.origin.note}</div>
    </div>
  );
}

export function ShellEggs() {
  const foundIds = useEggStore((s) => s.foundEggIds);
  const found = new Set(foundIds);
  const total = SHELL_EGGS.length;
  const pct = total === 0 ? 0 : Math.round((foundIds.length / total) * 100);

  // Discovery order, so the collection reads as a history of what the player
  // thought to try rather than as the catalog's own ordering.
  const ordered = foundIds
    .map((id) => SHELL_EGGS.find((e) => e.id === id))
    .filter((e): e is ShellEggDef => !!e);

  const missingTabbable = SHELL_EGGS.filter(
    (e) => !found.has(e.id) && e.discoverable,
  ).length;

  return (
    // `flex-1 min-h-0` rather than `h-full`: as a flex child, `h-full` resolves
    // against the parent's content height and lets the card grid push the
    // footer out of the window instead of scrolling inside it — which loses
    // the Tab hint, the one line on this screen that actually helps.
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center gap-2 mb-3">
        <BarMeter
          fraction={total === 0 ? 0 : foundIds.length / total}
          tone="primary"
          height={5}
          lit={foundIds.length > 0}
        />
        <span className="type-micro text-muted tabular-nums flex-shrink-0 w-8 text-right">
          {pct}%
        </span>
      </div>

      {ordered.length === 0 ? (
        <EmptyState
          glyph="terminal"
          title="Nothing typed yet"
          body="This shell answers more than help lists. Some of it Tab knows about. Some of it you have to remember on your own."
          action={{ label: 'OPEN CONSOLE', app: 'terminal' }}
          footnote={`${total} responses ship with this OS. Nobody who works here wrote them down.`}
        />
      ) : (
        <div className="flex-1 overflow-y-auto grid grid-cols-2 gap-2 pr-0.5">
          {ordered.map((egg) => (
            <Card key={egg.id} egg={egg} />
          ))}
        </div>
      )}

      <div className="border-t border-border pt-2 mt-2 text-[10px] text-muted tracking-widest flex items-center justify-between gap-3">
        <span>
          {missingTabbable > 0
            ? `${missingTabbable} of the ones you are missing are in Tab-completion.`
            : 'Everything left is unlisted. Tab will not help you.'}
        </span>
        <span className="text-muted/60 shrink-0">shipped with the OS · costs nothing</span>
      </div>
    </div>
  );
}
