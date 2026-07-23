import { useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useCheatStore } from '../../store/cheatStore';
import { ACHIEVEMENTS } from '../../engine/Achievements';
import { CHEATS } from '../../data/cheats';
import { DebugHooks } from './DebugHooks';
import { Icon } from '../ui/Icon';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { BarMeter } from '../ui/Meter';
import { SaveMarkBadge } from '../ui/SaveMark';

/**
 * The trophy case. Renders the full achievement catalog against the player's
 * unlocked set — earned trophies read bright, locked ones stay greyed. Hidden
 * achievements (faction alignments) mask their title/description until earned
 * so they land as a surprise. Read-only: unlocking happens on tick via
 * `checkAchievements`.
 */
export function Achievements() {
  const unlocked = useUIStore((s) => s.achievements);
  const mark = useCheatStore((s) => s.mark);
  const boardInstalled = useCheatStore((s) => s.boardInstalled);
  const hooksFound = useCheatStore((s) => s.usedCodeIds.length);
  const unlockedSet = new Set(unlocked);

  // The hooks tab does not exist until the board is in. A player who has never
  // typed a code should see no trace of the system at all — discovery is the
  // whole point, and a greyed-out tab is a spoiler with extra steps.
  const [tab, setTab] = useState<'trophies' | 'hooks'>('trophies');
  const showing = boardInstalled ? tab : 'trophies';

  const earnedCount = ACHIEVEMENTS.filter((a) => unlockedSet.has(a.id)).length;
  const nextUpId = ACHIEVEMENTS.find(
    (a) => !unlockedSet.has(a.id) && !a.hidden,
  )?.id;
  const total = ACHIEVEMENTS.length;
  const pct = total === 0 ? 0 : Math.round((earnedCount / total) * 100);

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <AppHeader title={showing === 'hooks' ? 'Debug Hooks' : 'Trophy Case'}>
        {showing === 'hooks' ? (
          <HeaderPill tone={hooksFound > 0 ? 'primary' : 'muted'}>
            {hooksFound} / {CHEATS.length} FOUND
          </HeaderPill>
        ) : (
          <HeaderPill tone={earnedCount > 0 ? 'primary' : 'muted'}>
            {earnedCount} / {total} UNLOCKED
          </HeaderPill>
        )}
      </AppHeader>

      {boardInstalled && (
        <div className="flex gap-0 mb-3 border-b border-border">
          {(['trophies', 'hooks'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={[
                'px-3 py-1.5 type-micro tracking-widest border-b-2 -mb-px transition-colors',
                showing === t
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted hover:text-text',
              ].join(' ')}
            >
              {t === 'trophies' ? 'TROPHIES' : 'DEBUG HOOKS'}
            </button>
          ))}
        </div>
      )}

      {showing === 'hooks' ? (
        <DebugHooks />
      ) : (
        <>
      {/* Progress rail. The glow stays: this is light from an earned trophy,
          not a decorative depth shadow (CLAUDE.md §8a.14). */}
      <div className="flex items-center gap-2 mb-3">
        <BarMeter fraction={total === 0 ? 0 : earnedCount / total} tone="primary" height={5} lit={earnedCount > 0} />
        <span className="type-micro text-muted tabular-nums flex-shrink-0 w-8 text-right">
          {pct}%
        </span>
      </div>

      <div className="flex-1 overflow-y-auto grid grid-cols-2 gap-2 pr-0.5">
        {ACHIEVEMENTS.map((a) => {
          const earned = unlockedSet.has(a.id);
          const masked = a.hidden && !earned;
          const nextUp = a.id === nextUpId;
          return (
            <div
              key={a.id}
              className={[
                'relative border p-2 flex items-start gap-2 transition-colors',
                earned
                  ? 'border-primary bg-primary-ghost/20 elev-flat'
                  : nextUp
                    ? 'border-accent/50 bg-accent/5'
                    : 'border-border/60 border-dashed bg-background',
              ].join(' ')}
              title={
                masked
                  ? 'Hidden — keep playing to reveal.'
                  : `${a.title} — ${a.description}`
              }
            >
              <div
                className={[
                  'shrink-0 mt-0.5',
                  earned
                    ? 'text-primary'
                    : nextUp
                      ? 'text-accent/80'
                      : 'text-muted/50',
                ].join(' ')}
              >
                <Icon name={earned ? 'trophy' : 'crack'} size={16} />
              </div>
              <div className="min-w-0">
                <div
                  className={[
                    'tracking-wider truncate',
                    earned
                      ? 'text-primary'
                      : masked
                        ? 'text-muted/70'
                        : 'text-muted',
                  ].join(' ')}
                >
                  {masked ? '???' : a.title}
                </div>
                <div className="text-[10px] text-muted/80 leading-snug mt-0.5">
                  {masked
                    ? 'Hidden achievement — earn it to reveal.'
                    : a.description}
                </div>
                <div
                  className={[
                    'text-[9px] tracking-widest mt-1',
                    earned
                      ? 'text-primary/80'
                      : nextUp
                        ? 'text-accent'
                        : 'text-muted/50',
                  ].join(' ')}
                >
                  {earned ? '✓ UNLOCKED' : nextUp ? '▸ NEXT UP' : '▪ LOCKED'}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-border pt-2 mt-2 text-[10px] text-muted tracking-widest flex items-center justify-between gap-3">
        <span>Trophies are per identity — a fresh gateway starts the case empty.</span>
        {/* The mark sits next to the trophies deliberately: they are still
            unlocking, which is what "soft" means. */}
        <SaveMarkBadge mark={mark} />
      </div>
        </>
      )}
    </div>
  );
}
