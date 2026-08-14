import { useGameStore } from '../../store/gameStore';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { FinanceEngine } from '../../engine/FinanceEngine';
import { useFinanceStore } from '../../store/financeStore';
import { SegmentMeter } from '../ui/Meter';
import { usePlayerStore } from '../../store/playerStore';
import { SoundEngine } from '../../engine/SoundEngine';
import {
  DiscoveryEngine,
  SCANNER_RANGE_BY_LEVEL,
  SCANNER_PROBE_TICKS_BY_LEVEL,
} from '../../engine/DiscoveryEngine';
import { TraceEngine } from '../../engine/TraceEngine';
import * as SensorEngine from '../../engine/SensorEngine';
import type { PlayerHardware } from '../../types/player';
import { HARDWARE_CAPS } from '../../store/playerStore';
import { LoadoutEngine, MAX_LOADOUT_SLOTS } from '../../engine/LoadoutEngine';
import { RequirementsEngine } from '../../engine/RequirementsEngine';
import { MusicEngine } from '../../engine/MusicEngine';
import {
  cardName,
  factoryTrackIds,
  needsWavetable,
  profileForTier,
} from '../../engine/SoundcardEngine';
import { useUIStore } from '../../store/uiStore';

type Slot = keyof PlayerHardware;

const CAPS = HARDWARE_CAPS;

const ROWS: Array<{ slot: Slot; label: string; max: number; format: (v: number) => string }> = [
  {
    slot: 'cpuSlots',
    label: 'CPU SLOTS',
    max: CAPS.cpuSlots,
    // Past the loadout cap, extra slots buy compute (depth), not more tools.
    format: (v) =>
      `loadout ${Math.min(v, MAX_LOADOUT_SLOTS)}/${MAX_LOADOUT_SLOTS} tools · ${v}/${CAPS.cpuSlots} compute`,
  },
  { slot: 'cpuLevel', label: 'CPU LEVEL', max: CAPS.cpuLevel, format: (v) => `Level ${v}` },
  { slot: 'gpu', label: 'GPU', max: CAPS.gpu, format: (v) => (v === 0 ? 'none' : `Level ${v}`) },
  { slot: 'ramGb', label: 'RAM', max: CAPS.ramGb, format: (v) => `${v} GB` },
  {
    slot: 'modemSpeed',
    label: 'MODEM',
    max: CAPS.modemSpeed,
    format: (v) =>
      `L${v} · BW ${v} · −${Math.round((1 - TraceEngine.modemTransferFactor(v)) * 100)}% trace per file copied`,
  },
  {
    slot: 'encryption',
    label: 'ENCRYPTION',
    max: CAPS.encryption,
    format: (v) =>
      `L${v} · −${Math.round((1 - TraceEngine.encryptionMitigation(v)) * 100)}% trace against you`,
  },
  {
    slot: 'scanner',
    label: 'SCANNER',
    max: CAPS.scanner,
    format: (v) =>
      `L${v} · ${SCANNER_RANGE_BY_LEVEL[v] ?? 1}-hop reach · ${SCANNER_PROBE_TICKS_BY_LEVEL[v] ?? 30}t probe`,
  },
  {
    slot: 'motion',
    label: 'MOTION SENSOR',
    max: CAPS.motion,
    format: (v) =>
      v === 0
        ? 'no sensor — you will read about the raid, not hear it'
        : `L${v} · reads how close they are to the gateway itself`,
  },
  {
    slot: 'soundcard',
    label: 'SOUND CARD',
    max: CAPS.soundcard,
    format: (v) => {
      const p = profileForTier(v);
      return p ? `${p.name} · ${p.blurb}` : 'no audio device — tracker.exe is silent';
    },
  },
  {
    slot: 'sensor',
    label: 'TRAFFIC MONITOR',
    max: CAPS.sensor,
    format: (v) => {
      const range = SensorEngine.rangeForLevel(v);
      const reach = range === Infinity ? 'whole map' : `${range}-hop`;
      return `L${v} · ${reach} · ${SENSOR_DETAIL_LABEL[SensorEngine.detailForLevel(v)]}`;
    },
  },
];

/** What each resolution tier actually tells you about a contact. */
const SENSOR_DETAIL_LABEL: Record<SensorEngine.SensorDetail, string> = {
  blip: 'blips only',
  handle: 'handles',
  stance: 'neutral vs. rival',
  intent: 'target + ETA',
};

// The old `bar()` returned '■'.repeat(n) + '□'.repeat(5-n) as a *string*: it
// rendered with uneven gaps in the mono face, ignored the palette, and was
// tinted accent-cyan, which the colour roles reserve for money. Replaced by the
// shared <SegmentMeter> so every level in the game is drawn the same way.

/** Draw sizes. Round numbers a player can reason about, not a slider. */
const BORROW_STEPS = [5000, 15000, 40000];

export function HardwareManager() {
  const hardware = usePlayerStore((s) => s.hardware);
  const upgradeHardware = usePlayerStore((s) => s.upgradeHardware);
  const hardwareUpgradeCost = usePlayerStore((s) => s.hardwareUpgradeCost);
  const credits = useGameStore((s) => s.credits);
  const deductCredits = useGameStore((s) => s.deductCredits);
  const principal = useFinanceStore((s) => s.principal);
  const creditRating = useFinanceStore((s) => s.creditRating);
  const borrowable = FinanceEngine.borrowableNow(creditRating, principal);

  const handleUpgrade = (slot: Slot) => {
    const cost = hardwareUpgradeCost(slot as Exclude<Slot, never>);
    if (!deductCredits(cost)) return;
    const r = upgradeHardware(slot as Exclude<Slot, never>);
    if (!r.ok) {
      // refund (should be rare with cap check above)
      useGameStore.getState().addCredits(cost);
      return;
    }
    SoundEngine.creditGain();
    if (slot === 'soundcard') announceCard();
  };

  /**
   * Tell the player what the new card actually bought them, and — for a
   * wavetable card — start the bank download here.
   *
   * The purchase click is a real user gesture, and it is the honest moment for
   * an eight-megabyte load: the card ships with its wavetable ROM. A player who
   * never buys one never fetches it (ADR-0001).
   */
  const announceCard = () => {
    const tier = usePlayerStore.getState().hardware.soundcard;
    const profile = profileForTier(tier);
    if (!profile) return;
    const shipped = factoryTrackIds(tier).length;
    if (needsWavetable(tier)) {
      MusicEngine.prefetch(tier);
      useUIStore.getState().pushToast({
        kind: 'success',
        title: `${profile.name} INSTALLED`,
        body: `Wavetable ROM loading. ${shipped} release${shipped === 1 ? '' : 's'} on the card — open tracker.exe.`,
        ttl: 6000,
      });
      return;
    }
    useUIStore.getState().pushToast({
      kind: 'success',
      title: `${profile.name} INSTALLED`,
      body: `FM synthesis, ${shipped} release${shipped === 1 ? '' : 's'} on the card. Open tracker.exe.`,
      ttl: 6000,
    });
  };

  // What the gateway can actually supply — the same numbers RequirementsEngine
  // checks a tool against. (This panel used to print a "hack speed +N%" figure
  // computed from cpu × modem that NOTHING in the game read; nothing runs
  // faster for owning a better CPU, so quoting a speed-up was a lie.)
  const cap = RequirementsEngine.capacity(hardware);
  // Quote the number the engine actually applies, not the old fictional
  // "level × 20%" (which claimed +160% at L8 and did nothing at all).
  const traceResist = Math.round(
    (1 - TraceEngine.encryptionMitigation(hardware.encryption)) * 100,
  );
  // The real loadout cap comes from CPU slots (LoadoutEngine), not from RAM —
  // this line used to claim `ramGb / 4`, which matched nothing.
  const toolCap = LoadoutEngine.capFor(hardware);

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <AppHeader title="Gateway Hardware">
        <HeaderPill tone="muted">TRINITY MK.II</HeaderPill>
      </AppHeader>

      <div className="space-y-2 mb-4 flex-1 min-h-0 overflow-y-auto pr-1">
        {ROWS.map(({ slot, label, max, format }) => {
          const value = hardware[slot];
          const cost = hardwareUpgradeCost(slot);
          const atCap = value >= max;
          const canAfford = credits >= cost;
          return (
            // Fixed row height with the detail on its own line: the old
            // single-line layout let long values ("loadout 2/4 tools · 2/12
            // compute") wrap, so rows jumped ~20px and the list read as ragged.
            <div
              key={slot}
              className={[
                'grid grid-cols-[128px_1fr_128px] items-center gap-3 border bg-background px-2.5 py-2 transition-colors',
                atCap
                  ? 'border-primary/25'
                  : 'border-border hover:border-border-hot',
              ].join(' ')}
            >
              <div className="min-w-0">
                <div className="type-micro text-muted tracking-[0.16em] truncate">
                  {label}
                </div>
                <SegmentMeter
                  value={value}
                  max={max}
                  scale={8}
                  tone={atCap ? 'primary' : 'accent'}
                  segWidth={8}
                  height={6}
                  className="mt-1"
                  title={`Tier ${value} of ${max}`}
                />
              </div>

              <div className="min-w-0">
                <div
                  className="text-text tabular-nums leading-tight truncate"
                  title={format(value)}
                >
                  {format(value)}
                </div>
                <div className="type-micro text-border-hot tabular-nums mt-0.5">
                  TIER {value}/{max}
                </div>
              </div>

              {atCap ? (
                <span className="type-micro text-primary-dim tracking-[0.18em] text-right pr-1">
                  ▪ MAX TIER
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleUpgrade(slot)}
                  disabled={!canAfford}
                  title={
                    canAfford
                      ? `Upgrade to tier ${value + 1} for ¢${cost.toLocaleString()}`
                      : `Needs ¢${cost.toLocaleString()} — you have ¢${credits.toLocaleString()}`
                  }
                  className={[
                    'h-[24px] px-2 border text-[10px] tracking-widest tabular-nums transition-colors',
                    canAfford
                      ? 'border-primary text-primary hover:bg-primary hover:text-background'
                      : 'border-border text-border-hot cursor-not-allowed',
                  ].join(' ')}
                >
                  UP ¢{cost.toLocaleString()}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Credit sits HERE rather than in its own window: this is the screen
          where a player discovers they cannot afford the part they want, which
          is the only moment a loan is an interesting offer rather than an
          abstraction. */}
      <div className="border-t border-border pt-2 text-[10px] text-muted shrink-0">
        <div className="flex items-baseline justify-between mb-1">
          <span className="text-primary tracking-widest">CREDIT LINE</span>
          <span className="text-muted">
            standing {creditRating} · limit ¢{FinanceEngine.creditLimit(creditRating).toLocaleString()}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Outstanding</span>
          <span className={principal > 0 ? 'text-trace-warm' : 'text-muted'}>
            {principal > 0
              ? `¢${principal.toLocaleString()} · ${(FinanceEngine.rateFor(principal) * 100).toFixed(1)}%/cycle · +¢${FinanceEngine.interestFor(principal).toLocaleString()} per bill`
              : 'nothing borrowed'}
          </span>
        </div>
        <div className="flex justify-between items-center mt-1 gap-2">
          <span>Available ¢{borrowable.toLocaleString()}</span>
          <span className="flex gap-1">
            {BORROW_STEPS.map((amount) => (
              <button
                key={amount}
                type="button"
                disabled={amount > borrowable}
                onClick={() => useFinanceStore.getState().borrow(amount)}
                className={[
                  'px-2 py-0.5 border text-[10px] tracking-widest',
                  amount <= borrowable
                    ? 'border-accent text-accent hover:bg-accent hover:text-background'
                    : 'border-border text-border-hot cursor-not-allowed',
                ].join(' ')}
                title={
                  amount > borrowable
                    ? `Beyond your credit line. Raise your reputation, or repay what you carry.`
                    : `Draw ¢${amount.toLocaleString()}. Rate on the whole balance becomes ${(FinanceEngine.rateFor(principal + amount) * 100).toFixed(1)}% per cycle — ¢${FinanceEngine.interestFor(principal + amount).toLocaleString()} added to every bill until it is repaid.`
                }
              >
                BORROW ¢{(amount / 1000).toFixed(0)}k
              </button>
            ))}
            <button
              type="button"
              disabled={principal <= 0 || credits <= 0}
              onClick={() => useFinanceStore.getState().repay(Math.min(principal, credits))}
              className={[
                'px-2 py-0.5 border text-[10px] tracking-widest',
                principal > 0 && credits > 0
                  ? 'border-primary text-primary hover:bg-primary hover:text-background'
                  : 'border-border text-border-hot cursor-not-allowed',
              ].join(' ')}
              title={
                principal <= 0
                  ? 'Nothing outstanding.'
                  : `Repay ¢${Math.min(principal, credits).toLocaleString()} — everything the balance covers. Settling early costs nothing extra.`
              }
            >
              REPAY
            </button>
          </span>
        </div>
      </div>

      <div className="border-t border-border pt-2 text-[10px] text-muted shrink-0">
        <div className="text-primary tracking-widest mb-1">PERFORMANCE</div>
        <div className="flex justify-between">
          <span>Compute budget</span>
          <span className="text-accent">
            {cap.cpu} CPU · {cap.ram} GB RAM · BW {cap.bandwidth}
            {cap.gpu > 0 ? ` · GPU ${cap.gpu}` : ''}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Trace resist</span>
          <span className="text-accent">
            −{traceResist}% trace speed (live + escalation)
          </span>
        </div>
        <div className="flex justify-between">
          <span>Tool capacity</span>
          <span className="text-accent">{toolCap} simultaneous tools</span>
        </div>
        <div className="flex justify-between">
          <span>Scanner reach</span>
          <span className="text-accent">
            {DiscoveryEngine.rangeForLevel(hardware.scanner)} hop
            {DiscoveryEngine.rangeForLevel(hardware.scanner) === 1 ? '' : 's'} past known
          </span>
        </div>
        <div className="flex justify-between">
          <span>Probe duration</span>
          <span className="text-accent">
            {DiscoveryEngine.probeTicksForLevel(hardware.scanner)} ticks per ghost
          </span>
        </div>
        <div className="flex justify-between">
          <span>Audio</span>
          <span className="text-accent">
            {hardware.soundcard === 0
              ? 'no device'
              : `${cardName(hardware.soundcard)} · ${factoryTrackIds(hardware.soundcard).length} factory releases`}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Traffic monitor</span>
          <span className="text-accent">
            {SensorEngine.rangeForLevel(hardware.sensor) === Infinity
              ? 'whole map'
              : `${SensorEngine.rangeForLevel(hardware.sensor)} hop${
                  SensorEngine.rangeForLevel(hardware.sensor) === 1 ? '' : 's'
                } from gateway`}
            {' · '}
            {SENSOR_DETAIL_LABEL[SensorEngine.detailForLevel(hardware.sensor)]}
          </span>
        </div>
      </div>
    </div>
  );
}
