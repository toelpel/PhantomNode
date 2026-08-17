import { useState } from 'react';
import { AppHeader } from '../ui/AppHeader';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { SOFTWARE_CATALOG, getSoftwareById } from '../../data/software';
import {
  RequirementsEngine,
  type RequirementCheck,
} from '../../engine/RequirementsEngine';
import { ToolResolution } from '../../engine/ToolResolution';
import { VendorEngine } from '../../engine/VendorEngine';
import { EthicsEngine } from '../../engine/EthicsEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import type { Software, SoftwareCategory, VersionRole } from '../../types/player';

const CATEGORY_LABEL: Record<SoftwareCategory, string> = {
  ai_disrupter: 'AI',
  proxy_bypass: 'PROXY',
  password_cracker: 'CRACKER',
  log_deleter: 'LOG',
  log_forge: 'FORGE',
  trace_tracker: 'TRACE',
  ip_spoofer: 'SPOOF',
  file_copier: 'FILE',
  bank_tool: 'BANK',
  lan: 'LAN',
};

// What a higher version buys, spelled out per role so a purchase is a decision
// about reach vs. tempo rather than a "bigger number" reflex (#156).
const ROLE_TAG: Record<VersionRole, { label: string; buys: string; cls: string }> = {
  gate: { label: 'GATE', buys: 'buys reach — works at/below the target level, fails above', cls: 'text-accent border-accent/50' },
  speed: { label: 'SPEED', buys: 'buys tempo — resolves faster the further you over-level', cls: 'text-primary border-primary/50' },
  both: { label: 'GATE+SPEED', buys: 'reach to touch the target and tempo from the over-level margin', cls: 'text-helix border-helix/50' },
};

/** Small badge: what this tool's version means (reach / tempo / both / gamble). */
function RoleTag({ tool }: { tool: Software }) {
  const role = ToolResolution.roleOf(tool);
  const gamble = ToolResolution.resolveClassOf(tool) === 'gamble';
  const t = ROLE_TAG[role];
  return (
    <span className="inline-flex items-center gap-1">
      <span
        className={`type-micro px-1 border tracking-widest ${t.cls}`}
        title={t.buys}
      >
        {t.label}
      </span>
      {gamble && (
        <span
          className="type-micro px-1 border tracking-widest text-trace-warm border-trace-warm/50"
          title="Gamble tool — fast, but only lands on a target soft enough for its version; whiffs (and wastes trace) on anything harder."
        >
          GAMBLE
        </span>
      )}
    </span>
  );
}

/**
 * Per-axis requirement chips.
 *
 * These used to read `CPU 3/2` in red, which parses as a fraction — the player
 * had to guess that the second number was their own gateway. Now the shortfall
 * is spelled out (`CPU 3 ▸ have 2`) and satisfied axes stay quiet, so the eye
 * lands on the one thing blocking the purchase.
 */
function ReqChips({ check }: { check: RequirementCheck }) {
  return (
    <span className="inline-flex flex-wrap gap-x-1.5 gap-y-0.5">
      {check.axes.map((a) => (
        <span
          key={a.axis}
          className={[
            'type-micro px-1 border tabular-nums',
            a.ok
              ? 'text-muted border-border'
              : 'text-danger border-danger/50 bg-danger/10',
          ].join(' ')}
          title={
            a.ok
              ? `${a.label}: needs ${a.need}, gateway supplies ${a.have}`
              : `${a.label}: needs ${a.need}, gateway only supplies ${a.have} — upgrade required`
          }
        >
          {a.label} {a.need}
          {a.ok ? '' : ` ▸ have ${a.have}`}
        </span>
      ))}
    </span>
  );
}

export function SoftwareStore() {
  const credits = useGameStore((s) => s.credits);
  const deductCredits = useGameStore((s) => s.deductCredits);
  const addCredits = useGameStore((s) => s.addCredits);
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

  const ethics = usePlayerStore((s) => s.ethics);
  const standing = EthicsEngine.rungFor(ethics);
  const standingIdx = EthicsEngine.rungIndexFor(ethics);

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
    // The gate is enforced in the store, not here — this is one of three
    // purchase surfaces and the refusal has to mean the same thing on all of
    // them. A refused sale must not silently eat the credits.
    const r = buySoftware(id);
    if (!r.ok) {
      addCredits(price);
      setFlashId(id);
      setTimeout(() => setFlashId(null), 350);
      return;
    }
    SoundEngine.creditGain();
  };

  const handleBuy = (s: Software) => {
    const offer = VendorEngine.offerFor(s, ethics);
    if (!offer.sellable) return; // the row shows why; nothing to spend
    // Runnable? Buy straight away. Otherwise route through the confirm gate.
    if (RequirementsEngine.canRun(s, hardware)) performBuy(s.id, offer.price);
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
        {/* Live gateway capacity — the numbers every requirement chip is
            checked against, so it is promoted from the faintest line in the
            window to a bordered instrument strip. */}
        <div className="flex items-center gap-2 mt-1.5 type-micro tracking-wider">
          <span className="text-primary-dim tracking-[0.2em]">YOUR GATEWAY</span>
          <span className="flex items-center gap-1">
            {[
              ['CPU', cap.cpu, ''],
              ['RAM', cap.ram, 'G'],
              ['BW', cap.bandwidth, ''],
              ['GPU', cap.gpu, ''],
            ].map(([label, v, suffix]) => (
              <span
                key={label as string}
                className={[
                  'px-1.5 py-0.5 border tabular-nums',
                  v === 0
                    ? 'border-border text-border-hot'
                    : 'border-border-hot text-text',
                ].join(' ')}
              >
                {label} {v === 0 ? '—' : `${v}${suffix}`}
              </span>
            ))}
          </span>
        </div>
        {/* What the market thinks of you. A name and a direction — never the
            figure behind it (#321) — sitting next to the capacity strip because
            both of them are reasons a row is red. */}
        <div className="flex items-center gap-2 mt-1.5 type-micro tracking-wider">
          <span className="text-primary-dim tracking-[0.2em]">THE WIRE CALLS YOU</span>
          <span
            className={[
              'px-1.5 py-0.5 border tracking-widest',
              standingIdx < EthicsEngine.NEUTRAL_RUNG_INDEX
                ? 'border-danger/60 text-danger'
                : standingIdx > EthicsEngine.NEUTRAL_RUNG_INDEX
                  ? 'border-primary-dim text-primary'
                  : 'border-border-hot text-text',
            ].join(' ')}
            title="Standing with the underground. It decides what the fence will sell you and what they charge — never what a tool does once you own it."
          >
            {standing.toUpperCase()}
          </span>
          <span className="text-muted">{VendorEngine.priceNoteFor(ethics)}</span>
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
          const offer = VendorEngine.offerFor(s, ethics);
          const canAfford = credits >= offer.price;
          const flashing = flashId === s.id;
          const check = RequirementsEngine.check(s, hardware);
          const refused = !isOwned && !offer.sellable;
          return (
            // Two lines instead of three, and the category rail carries the
            // version — the old row printed it twice ("[PROXY v1] Proxy-Bypass
            // v1") and only four products fit in the window.
            <div
              key={s.id}
              className={[
                'flex items-stretch gap-2.5 px-2 py-1.5 mb-1 border bg-background transition-colors',
                isOwned
                  ? 'border-primary/30 opacity-70'
                  : flashing
                    ? 'border-danger bg-danger/10'
                    : refused
                      ? 'border-trace-warm/40'
                      : !check.met
                        ? 'border-danger/30 hover:border-danger/60'
                        : 'border-border hover:border-accent hover:bg-surface-raised/40',
              ].join(' ')}
            >
              {/* Category rail — turns the flat list into scannable bands. */}
              <div
                className="shrink-0 w-[62px] flex flex-col items-start justify-center border-l-2 pl-1.5"
                style={{
                  borderColor: isOwned
                    ? 'rgb(var(--color-primary-dim))'
                    : check.met
                      ? 'rgb(var(--color-border))'
                      : 'rgb(var(--color-danger))',
                }}
              >
                <span className="type-micro text-muted tracking-[0.14em] leading-none">
                  {CATEGORY_LABEL[s.category]}
                </span>
                <span className="type-micro text-border-hot tabular-nums leading-none mt-0.5">
                  v{s.version}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={isOwned ? 'text-muted' : 'text-text'}>
                    {s.name}
                  </span>
                  <RoleTag tool={s} />
                  {offer.requiresRung && !refused && !isOwned && (
                    <span
                      className="type-micro px-1 border tracking-widest text-primary-dim border-primary-dim/50"
                      title={`The fence only moves this to people the scene calls ${offer.requiresRung} or better.`}
                    >
                      ✓ {offer.requiresRung.toUpperCase()}
                    </span>
                  )}
                  {refused && (
                    <span className="type-micro px-1 border tracking-widest text-trace-warm border-trace-warm/50">
                      ⌀ WON'T DEAL
                    </span>
                  )}
                  {!check.met && (
                    <span className="type-micro text-danger tracking-widest">
                      ⚠ {isOwned ? "CAN'T RUN" : 'NEEDS UPGRADE'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap mt-0.5">
                  <span className="type-micro text-muted">{s.description}</span>
                  <ReqChips check={check} />
                </div>
                {/* A refusal states its reason in the fence's voice. A greyed
                    row with no explanation is indistinguishable from a bug. */}
                {refused && (
                  <div className="type-micro text-trace-warm mt-1 leading-snug">
                    {offer.refusal}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={[
                    'text-[11px] tabular-nums w-[62px] text-right',
                    isOwned || refused
                      ? 'text-border-hot'
                      : canAfford
                        ? 'text-accent'
                        : 'text-danger/70',
                  ].join(' ')}
                  title={
                    isOwned
                      ? undefined
                      : [
                          offer.multiplier === 1
                            ? `List price. ${VendorEngine.priceNoteFor(ethics)}.`
                            : `List ¢${s.price.toLocaleString()} — ${VendorEngine.priceNoteFor(ethics)}.`,
                          canAfford ? '' : `You have ¢${credits.toLocaleString()}.`,
                        ]
                          .filter(Boolean)
                          .join(' ')
                  }
                >
                  ¢{offer.price.toLocaleString()}
                </span>
                {isOwned ? (
                  <span className="type-micro text-primary-dim tracking-widest w-[68px] text-right">
                    ✓ OWNED
                  </span>
                ) : refused ? (
                  <span
                    className="type-micro text-trace-warm tracking-widest w-[68px] text-right"
                    title={offer.refusal}
                  >
                    NOT FOR
                    <br />
                    YOU
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleBuy(s)}
                    title={
                      !check.met
                        ? 'Your gateway cannot run this yet — buying it is allowed'
                        : canAfford
                          ? `Buy for ¢${s.price.toLocaleString()}`
                          : `Needs ¢${s.price.toLocaleString()} — you have ¢${credits.toLocaleString()}`
                    }
                    className={[
                      'h-[22px] px-2 border text-[10px] tracking-widest w-[68px] transition-colors',
                      // BUY is green here exactly as it is in the Market
                      // Terminal — the same verb had two colour languages in
                      // the two shops.
                      !check.met
                        ? 'border-danger/60 text-danger hover:bg-danger hover:text-background'
                        : canAfford
                          ? 'border-primary-dim text-primary hover:bg-primary hover:text-background'
                          : 'border-border text-border-hot',
                    ].join(' ')}
                  >
                    BUY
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
            performBuy(confirm.id, VendorEngine.offerFor(confirm, ethics).price);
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
