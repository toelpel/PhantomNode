import { useMemo, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useCheatStore } from '../../store/cheatStore';
import { ACHIEVEMENTS } from '../../engine/Achievements';
import { EthicsEngine } from '../../engine/EthicsEngine';
import { usePlayerStore } from '../../store/playerStore';
import { CHEATS } from '../../data/cheats';
import { DebugHooks } from './DebugHooks';
import { ShellEggs } from './ShellEggs';
import { SHELL_EGGS } from '../../data/shellEggs';
import { Persistence } from '../../engine/Persistence';
import { Graveyard } from '../ui/Graveyard';
import { useEggStore } from '../../store/eggStore';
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
type Tab = 'trophies' | 'hooks' | 'shell' | 'graveyard';

const TAB_LABEL: Record<Tab, string> = {
  trophies: 'TROPHIES',
  hooks: 'DEBUG HOOKS',
  shell: 'SHELL',
  graveyard: 'GRAVEYARD',
};

const TAB_TITLE: Record<Tab, string> = {
  trophies: 'Trophy Case',
  hooks: 'Debug Hooks',
  shell: 'Shell Responses',
  graveyard: 'Graveyard',
};

export function Achievements() {
  const ethics = usePlayerStore((s) => s.ethics);
  const unlocked = useUIStore((s) => s.achievements);
  const mark = useCheatStore((s) => s.mark);
  const boardInstalled = useCheatStore((s) => s.boardInstalled);
  const hooksFound = useCheatStore((s) => s.usedCodeIds.length);
  const eggsFound = useEggStore((s) => s.foundEggIds.length);
  const unlockedSet = new Set(unlocked);

  // The hooks tab does not exist until the board is in. A player who has never
  // typed a code should see no trace of the system at all — discovery is the
  // whole point, and a greyed-out tab is a spoiler with extra steps.
  //
  // The SHELL tab is the opposite and deliberately so: it is present from the
  // first boot, with no gate, because there is nothing here to unlock. His
  // hooks arrived with a piece of hardware; these came with the operating
  // system, and half of them are sitting in Tab-completion already.
  const [tab, setTab] = useState<Tab>('trophies');
  const showing: Tab = tab === 'hooks' && !boardInstalled ? 'trophies' : tab;
  // The graveyard is ungated like SHELL: there is nothing to unlock, and an
  // empty roster is honest rather than a spoiler. Read once per mount — it only
  // changes when a run ends, and a run ending unmounts this window anyway.
  const graveyard = useMemo(() => Persistence.listGraveyard(), []);
  const tabs: Tab[] = boardInstalled
    ? ['trophies', 'hooks', 'shell', 'graveyard']
    : ['trophies', 'shell', 'graveyard'];

  const earnedCount = ACHIEVEMENTS.filter((a) => unlockedSet.has(a.id)).length;
  const nextUpId = ACHIEVEMENTS.find(
    (a) => !unlockedSet.has(a.id) && !a.hidden,
  )?.id;
  const total = ACHIEVEMENTS.length;
  const pct = total === 0 ? 0 : Math.round((earnedCount / total) * 100);

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      {/* The scene's opinion, on the identity screen where it belongs — and
          only ever as a name. The number behind it is never rendered anywhere
          (#321): naming the axis was supposed to make it legible, not turn it
          into a slider to optimise. */}
      <AppHeader title={TAB_TITLE[showing]}>
        <HeaderPill tone="muted" title="What the underground calls you. It follows from the work you take and who you take it from.">
          {EthicsEngine.rungFor(ethics)}
        </HeaderPill>
        {showing === 'graveyard' ? (
          <HeaderPill tone={graveyard.length > 0 ? 'danger' : 'muted'}>
            {graveyard.length} BURNED
          </HeaderPill>
        ) : showing === 'hooks' ? (
          <HeaderPill tone={hooksFound > 0 ? 'primary' : 'muted'}>
            {hooksFound} / {CHEATS.length} FOUND
          </HeaderPill>
        ) : showing === 'shell' ? (
          <HeaderPill tone={eggsFound > 0 ? 'primary' : 'muted'}>
            {eggsFound} / {SHELL_EGGS.length} FOUND
          </HeaderPill>
        ) : (
          <HeaderPill tone={earnedCount > 0 ? 'primary' : 'muted'}>
            {earnedCount} / {total} UNLOCKED
          </HeaderPill>
        )}
      </AppHeader>

      {/* Four tabs no longer fit a phone's width, and this component is what the
          Mobile Shell renders for its trophy case — so the strip scrolls in its
          own container rather than making the window scroll sideways. */}
      <div className="flex gap-0 mb-3 border-b border-border overflow-x-auto flex-nowrap">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={[
              'px-3 py-1.5 type-micro tracking-widest border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0',
              showing === t
                ? 'border-primary text-primary'
                : 'border-transparent text-muted hover:text-text',
            ].join(' ')}
          >
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>

      {showing === 'hooks' ? (
        <DebugHooks />
      ) : showing === 'shell' ? (
        <ShellEggs />
      ) : showing === 'graveyard' ? (
        <div className="flex-1 overflow-y-auto pr-1">
          <Graveyard entries={graveyard} />
        </div>
      ) : (
        <>
      {/* Progress rail. The glow stays: this is light from an earned trophy,
          not a decorative depth shadow (CLAUDE.md §8a.14). */}
      <div className="flex items-center gap-2 mb-3">
        <BarMeter fraction={total === 0 ? 0 : earnedCount / total} tone="primary" height={5} lit={earnedCount > 0} />
        <span className="type-micro text-muted tabular-nums shrink-0 w-8 text-right">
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
