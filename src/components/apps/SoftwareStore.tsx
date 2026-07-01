import { useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { SOFTWARE_CATALOG, getSoftwareById } from '../../data/software';
import { SoundEngine } from '../../engine/SoundEngine';
import type { SoftwareCategory } from '../../types/player';

const CATEGORY_LABEL: Record<SoftwareCategory, string> = {
  ai_disrupter: 'AI',
  proxy_bypass: 'PROXY',
  password_cracker: 'CRACKER',
  log_deleter: 'LOG',
  trace_tracker: 'TRACE',
  ip_spoofer: 'SPOOF',
  file_copier: 'FILE',
  bank_tool: 'BANK',
};

export function SoftwareStore() {
  const credits = useGameStore((s) => s.credits);
  const deductCredits = useGameStore((s) => s.deductCredits);
  const owned = usePlayerStore((s) => s.software);
  const buySoftware = usePlayerStore((s) => s.buySoftware);
  const giftedIds = usePlayerStore((s) => s.giftedSoftwareIds);
  const claimGift = usePlayerStore((s) => s.claimGift);
  const [filter, setFilter] = useState<SoftwareCategory | 'all'>('all');
  const [flashId, setFlashId] = useState<string | null>(null);

  const ownedIds = new Set(owned.map((s) => s.id));
  const gifts = giftedIds
    .map((id) => getSoftwareById(id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const handleClaim = (id: string) => {
    if (claimGift(id)) SoundEngine.creditGain();
  };
  const list = SOFTWARE_CATALOG.filter(
    (s) => filter === 'all' || s.category === filter,
  );

  const handleBuy = (id: string, price: number) => {
    if (!deductCredits(price)) {
      setFlashId(id);
      setTimeout(() => setFlashId(null), 350);
      return;
    }
    buySoftware(id);
    SoundEngine.creditGain();
  };

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <div className="border-b border-border pb-2 mb-2">
        <div className="flex items-center justify-between">
          <span className="text-primary tracking-[0.2em]">DARKNET MARKET</span>
          <span className="text-accent">¢ {credits.toLocaleString()}</span>
        </div>
        <div className="flex items-center gap-1 mt-2 text-[10px] flex-wrap">
          <FilterChip
            label="ALL"
            active={filter === 'all'}
            onClick={() => setFilter('all')}
          />
          {Object.entries(CATEGORY_LABEL).map(([k, label]) => (
            <FilterChip
              key={k}
              label={label}
              active={filter === (k as SoftwareCategory)}
              onClick={() => setFilter(k as SoftwareCategory)}
            />
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pr-1">
        {gifts.length > 0 && (
          <div className="mb-3">
            <div className="text-[10px] text-primary tracking-[0.2em] mb-1">
              ★ GIFTED — anonymous drop
            </div>
            {gifts.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 p-2 mb-1 border border-primary bg-primary/5 glow-green"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-muted tracking-widest">
                      [{CATEGORY_LABEL[s.category]} v{s.version}]
                    </span>
                    <span className="text-primary">{s.name}</span>
                  </div>
                  <div className="text-muted text-[10px] mt-0.5">
                    {s.description} · CPU {s.cpuCost}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-primary text-[11px] tabular-nums w-[60px] text-right">
                    FREE
                  </span>
                  <button
                    type="button"
                    onClick={() => handleClaim(s.id)}
                    className="px-2 py-0.5 border border-primary text-primary text-[10px] tracking-widest w-[64px] hover:bg-primary hover:text-background"
                  >
                    [CLAIM]
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {list.map((s) => {
          const isOwned = ownedIds.has(s.id);
          const canAfford = credits >= s.price;
          const flashing = flashId === s.id;
          return (
            <div
              key={s.id}
              className={[
                'flex items-center justify-between gap-3 p-2 mb-1 border bg-background',
                isOwned
                  ? 'border-primary/40 opacity-60'
                  : flashing
                    ? 'border-danger glow-red'
                    : 'border-border hover:border-accent',
              ].join(' ')}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted tracking-widest">
                    [{CATEGORY_LABEL[s.category]} v{s.version}]
                  </span>
                  <span className="text-primary">{s.name}</span>
                </div>
                <div className="text-muted text-[10px] mt-0.5">
                  {s.description} · CPU {s.cpuCost}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-accent text-[11px] tabular-nums w-[60px] text-right">
                  ¢{s.price.toLocaleString()}
                </span>
                {isOwned ? (
                  <span className="text-primary text-[10px] tracking-widest w-[64px] text-right">
                    ✓ OWNED
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleBuy(s.id, s.price)}
                    className={[
                      'px-2 py-0.5 border text-[10px] tracking-widest w-[64px]',
                      canAfford
                        ? 'border-primary text-primary hover:bg-primary hover:text-background'
                        : 'border-border text-muted',
                    ].join(' ')}
                  >
                    [BUY]
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'px-2 py-0.5 border tracking-widest text-[10px]',
        active
          ? 'border-primary text-primary'
          : 'border-border text-muted hover:text-primary',
      ].join(' ')}
    >
      {label}
    </button>
  );
}
