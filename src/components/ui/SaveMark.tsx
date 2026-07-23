import type { SaveMark } from '../../types/cheat';
import { CheatEngine } from '../../engine/CheatEngine';

/**
 * The save's honesty mark, wherever it is stated.
 *
 * It is the entire price of using the previous owner's debug hooks, so it is
 * deliberately shown in more than one place — a single screen is a place a
 * player does not look. The wording itself lives in `CheatEngine.markLabel`,
 * shared with the shell, so the two cannot drift apart; only the styling is
 * here.
 */
const TONE: Record<SaveMark, string> = {
  clean: '',
  assisted: 'text-accent',
  compromised: 'text-[#e0a020]',
};

const TITLE: Record<SaveMark, string> = {
  clean: '',
  assisted:
    'This run used a comfort hook. Nothing is disabled and no trophy is withheld — the mark is a record, not a penalty.',
  compromised:
    'This run used a god-class hook. Nothing is disabled and no trophy is withheld — the mark is a record, not a penalty.',
};

export function SaveMarkBadge({
  mark,
  prefix = '',
}: {
  mark: SaveMark | undefined;
  /** Separator rendered before the badge, only when there is a badge. */
  prefix?: string;
}) {
  const m = mark ?? 'clean';
  const label = CheatEngine.markLabel(m);
  if (!label) return null;
  return (
    <>
      {prefix}
      <span className={`${TONE[m]} tracking-widest`} title={TITLE[m]}>
        {label}
      </span>
    </>
  );
}
