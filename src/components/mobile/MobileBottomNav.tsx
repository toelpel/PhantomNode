import type { ReactNode } from 'react';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { useMobileStore, type MobileTab } from '../../store/mobileStore';
import { MissionEngine } from '../../engine/MissionEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import { Icon, type IconName } from '../ui/Icon';

const TABS: Array<{ id: MobileTab; icon: IconName | null; label: string }> = [
  { id: 'net', icon: 'netmap', label: 'NET' },
  { id: 'contracts', icon: 'mission', label: 'JOBS' },
  { id: 'mail', icon: 'mail', label: 'MAIL' },
  { id: 'market', icon: 'store', label: 'MKT' },
  { id: 'more', icon: null, label: 'MORE' },
];

/**
 * Bottom tab bar — the thumb-driven top-level navigation for the Mobile Shell.
 * Actionable badges surface where the game wants attention: unread mail and
 * open contracts. Sits above the home indicator via safe-area padding.
 */
export function MobileBottomNav() {
  const tab = useMobileStore((s) => s.tab);
  const setTab = useMobileStore((s) => s.setTab);

  const missions = useGameStore((s) => s.missions);
  const mail = useGameStore((s) => s.mail);
  const rating = usePlayerStore((s) => s.rating);
  const faction = usePlayerStore((s) => s.faction);

  const openContracts = MissionEngine.getAvailableMissions(
    missions,
    rating,
    faction !== 'neutral',
  ).filter((m) => !m.accepted).length;

  const unreadMail = mail.filter(
    (m) => !m.outgoing && !m.archived && !m.read,
  ).length;

  const badgeFor = (id: MobileTab): number =>
    id === 'contracts' ? openContracts : id === 'mail' ? unreadMail : 0;

  return (
    <nav
      className="flex-none bg-[#080a0d] border-t border-border flex select-none"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {TABS.map((t) => {
        const isActive = tab === t.id;
        const badge = badgeFor(t.id);
        return (
          <button
            key={t.id}
            type="button"
            aria-label={t.label}
            aria-current={isActive}
            onClick={() => {
              if (!isActive) SoundEngine.uiClick();
              setTab(t.id);
            }}
            className={[
              'tap relative flex-1 h-14 flex flex-col items-center justify-center gap-1 border-t-2 transition-colors',
              isActive
                ? 'border-primary text-primary bg-primary-ghost/30'
                : 'border-transparent text-muted active:text-primary',
            ].join(' ')}
          >
            <span className="relative">
              {t.icon ? (
                <Icon name={t.icon} size={20} />
              ) : (
                <MoreGlyph active={isActive} />
              )}
              {badge > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 flex items-center justify-center bg-danger text-background text-[9px] font-bold leading-none tabular-nums">
                  {badge > 9 ? '9+' : badge}
                </span>
              )}
            </span>
            <span className="type-micro tracking-[0.15em] text-[10px] leading-none">
              {t.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

function MoreGlyph({ active }: { active: boolean }): ReactNode {
  const color = active ? 'rgb(var(--color-primary))' : 'currentColor';
  return (
    <svg width={20} height={20} viewBox="0 0 24 24" aria-hidden focusable="false">
      <circle cx="5" cy="12" r="2" fill={color} />
      <circle cx="12" cy="12" r="2" fill={color} />
      <circle cx="19" cy="12" r="2" fill={color} />
    </svg>
  );
}
