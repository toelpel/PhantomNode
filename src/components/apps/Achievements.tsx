import { useUIStore } from '../../store/uiStore';
import { ACHIEVEMENTS } from '../../engine/Achievements';
import { Icon } from '../ui/Icon';

/**
 * The trophy case. Renders the full achievement catalog against the player's
 * unlocked set — earned trophies read bright, locked ones stay greyed. Hidden
 * achievements (faction alignments) mask their title/description until earned
 * so they land as a surprise. Read-only: unlocking happens on tick via
 * `checkAchievements`.
 */
export function Achievements() {
  const unlocked = useUIStore((s) => s.achievements);
  const unlockedSet = new Set(unlocked);

  const earnedCount = ACHIEVEMENTS.filter((a) => unlockedSet.has(a.id)).length;
  const total = ACHIEVEMENTS.length;
  const pct = total === 0 ? 0 : Math.round((earnedCount / total) * 100);

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <div className="border-b border-border pb-1.5 mb-2 flex items-center justify-between">
        <span className="text-primary tracking-[0.2em] flex items-center gap-2">
          <Icon name="trophy" size={14} />
          TROPHY CASE
        </span>
        <span className="text-muted text-[10px] tabular-nums">
          {earnedCount} / {total} UNLOCKED
        </span>
      </div>

      {/* Progress bar — sharp, no radius, green fill. */}
      <div className="h-1.5 bg-surface border border-border mb-3">
        <div
          className="h-full bg-primary glow-green transition-[width] duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="flex-1 overflow-y-auto grid grid-cols-2 gap-2 pr-0.5">
        {ACHIEVEMENTS.map((a) => {
          const earned = unlockedSet.has(a.id);
          const masked = a.hidden && !earned;
          return (
            <div
              key={a.id}
              className={[
                'border p-2 flex items-start gap-2 bg-background',
                earned ? 'border-primary/70' : 'border-border/60 border-dashed',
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
                  earned ? 'text-primary' : 'text-muted/50',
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
                    earned ? 'text-primary/80' : 'text-muted/50',
                  ].join(' ')}
                >
                  {earned ? '✓ UNLOCKED' : 'LOCKED'}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-border pt-2 mt-2 text-[10px] text-muted tracking-widest">
        Trophies are per identity — a fresh gateway starts the case empty.
      </div>
    </div>
  );
}
