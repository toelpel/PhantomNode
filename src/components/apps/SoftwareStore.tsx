import { useState } from 'react';
import { AppHeader } from '../ui/AppHeader';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { SOFTWARE_CATALOG, getSoftwareById } from '../../data/software';
import {
  RequirementsEngine,
  type RequirementCheck,
} from '../../engine/RequirementsEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import type { Software, SoftwareCategory } from '../../types/player';

const CATEGORY_LABEL: Record<SoftwareCategory, string> = {
  ai_disrupter: 'AI',
  proxy_bypass: 'PROXY',
  password_cracker: 'CRACKER',
  log_deleter: 'LOG',
  trace_tracker: 'TRACE',
  ip_spoofer: 'SPOOF',
  file_copier: 'FILE',
  bank_tool: 'BANK',
  lan: 'LAN',
};

/** Per-axis requirement chips: muted when the gateway meets it, red (need/have) when short. */
function ReqChips({ check }: { check: RequirementCheck }) {
  return (
    <span className="inline-flex flex-wrap gap-x-2 gap-y-0.5">
      {check.axes.map((a) => (
        <span
          key={a.axis}
          className={a.ok ? 'text-muted' : 'text-danger'}
          title={
            a.ok
              ? `${a.label}: needs ${a.need}, gateway supplies ${a.have}`
              : `${a.label}: needs ${a.need}, gateway only supplies ${a.have} — upgrade required`
          }
        >
          {a.label} {a.need}
          {a.ok ? '' : `/${a.have}`}
        </span>
      ))}
    </span>
  );
}

export function SoftwareStore() {
  const credits = useGameStore((s) => s.credits);
  const deductCredits = useGameStore((s) => s.deductCredits);
  const owned = usePlayerStore((s) => s.software);
  const hardware = usePlayerStore((s) => s.hardware);
  const buySoftware = usePlayerStore((s) => s.buySoftware);
  const giftedIds = usePlayerStore((s) => s.giftedSoftwareIds);
  const claimGift = usePlayerStore((s) => s.claimGift);
  const [filter, setFilter] = useState<SoftwareCategory | 'all'>('all');
  const [flashId, setFlashId] = useState<string | null>(null);
  // Set when the player clicks BUY on a tool the gateway can't run yet — a
  // confirm gate, not a hard block (buy-ahead-of-hardware is allowed).
  const [confirm, setConfirm] = useState<Software | null>(null);

  const cap = RequirementsEngine.capacity(hardware);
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

  /** Actually spend + install. Shared by the direct path and the confirm dialog. */
  const performBuy = (id: string, price: number) => {
    if (!deductCredits(price)) {
      setFlashId(id);
      setTimeout(() => setFlashId(null), 350);
      return;
    }
    buySoftware(id);
    SoundEngine.creditGain();
  };

  const handleBuy = (s: Software) => {
    // Runnable? Buy straight away. Otherwise route through the confirm gate.
    if (RequirementsEngine.canRun(s, hardware)) performBuy(s.id, s.price);
    else setConfirm(s);
  };

  return (
    <div className="font-mono text-xs h-full flex flex-col relative">
      <div className="border-b border-border pb-2 mb-2">
        <AppHeader title="Darknet Market">
          <span className="text-accent tabular-nums text-[12px]">
            ¢{credits.toLocaleString()}
          </span>
        </AppHeader>
        {/* Live gateway capacity — the numbers every requirement is checked against. */}
        <div className="flex items-center gap-3 mt-1 text-[10px] text-muted tracking-wider">
          <span className="text-primary/70">GATEWAY</span>
          <span>CPU {cap.cpu}</span>
          <span>RAM {cap.ram}G</span>
          <span>BW {cap.bandwidth}</span>
          <span className={cap.gpu === 0 ? 'text-muted/60' : ''}>
            GPU {cap.gpu === 0 ? '—' : cap.gpu}
          </span>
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
            {gifts.map((s) => {
              const check = RequirementsEngine.check(s, hardware);
              return (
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
                      {!check.met && (
                        <span className="text-danger text-[9px] tracking-widest">
                          ⚠ CAN'T RUN
                        </span>
                      )}
                    </div>
                    <div className="text-muted text-[10px] mt-0.5">
                      {s.description}
                    </div>
                    <div className="text-[10px] mt-0.5">
                      <ReqChips check={check} />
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
              );
            })}
          </div>
        )}
        {list.map((s) => {
          const isOwned = ownedIds.has(s.id);
          const canAfford = credits >= s.price;
          const flashing = flashId === s.id;
          const check = RequirementsEngine.check(s, hardware);
          return (
            <div
              key={s.id}
              className={[
                'flex items-center justify-between gap-3 p-2 mb-1 border bg-background',
                isOwned
                  ? 'border-primary/40 opacity-60'
                  : flashing
                    ? 'border-danger glow-red'
                    : !check.met
                      ? 'border-danger/40 hover:border-danger'
                      : 'border-border hover:border-accent',
              ].join(' ')}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted tracking-widest">
                    [{CATEGORY_LABEL[s.category]} v{s.version}]
                  </span>
                  <span className="text-primary">{s.name}</span>
                  {!check.met && (
                    <span className="text-danger text-[9px] tracking-widest">
                      ⚠ {isOwned ? "CAN'T RUN" : 'NEEDS UPGRADE'}
                    </span>
                  )}
                </div>
                <div className="text-muted text-[10px] mt-0.5">
                  {s.description}
                </div>
                <div className="text-[10px] mt-0.5">
                  <ReqChips check={check} />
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
                    onClick={() => handleBuy(s)}
                    className={[
                      'px-2 py-0.5 border text-[10px] tracking-widest w-[64px]',
                      !check.met
                        ? 'border-danger/60 text-danger hover:bg-danger hover:text-background'
                        : canAfford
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

      {confirm && (
        <ConfirmBuy
          software={confirm}
          check={RequirementsEngine.check(confirm, hardware)}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            performBuy(confirm.id, confirm.price);
            setConfirm(null);
          }}
        />
      )}
    </div>
  );
}

/** Modal shown when buying a tool the gateway can't run yet. */
function ConfirmBuy({
  software,
  check,
  onCancel,
  onConfirm,
}: {
  software: Software;
  check: RequirementCheck;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="absolute inset-0 bg-background/85 flex items-center justify-center p-4 z-10">
      <div className="border border-danger bg-surface p-4 max-w-[340px] w-full">
        <div className="text-danger tracking-[0.2em] text-[11px] mb-2">
          ⚠ GATEWAY UNDERPOWERED
        </div>
        <div className="text-primary text-xs mb-1">{software.name}</div>
        <div className="text-muted text-[10px] mb-3">
          Dein Gateway kann dieses Tool nicht ausführen. Es lässt sich kaufen,
          bleibt aber ungenutzt, bis die Hardware aufgerüstet ist.
        </div>
        <div className="border-t border-border pt-2 mb-3 space-y-0.5">
          {check.failing.map((a) => (
            <div
              key={a.axis}
              className="flex justify-between text-[10px] text-danger"
            >
              <span>{a.label} benötigt</span>
              <span className="tabular-nums">
                {a.need} — hast {a.have}
              </span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1 border border-border text-muted text-[10px] tracking-widest hover:text-primary"
          >
            ABBRECHEN
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-3 py-1 border border-danger text-danger text-[10px] tracking-widest hover:bg-danger hover:text-background"
          >
            TROTZDEM KAUFEN
          </button>
        </div>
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
