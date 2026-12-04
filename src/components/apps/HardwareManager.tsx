import { useGameStore } from '../../store/gameStore';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { FinanceEngine } from '../../engine/FinanceEngine';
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


/**
 * A stock part buys no relief, and "−0% trace" says so in the least readable way
 * available — it parses as a typo. Name the baseline instead.
 */
function relief(fraction: number, what: string): string {
  const pct = Math.round(fraction * 100);
  return pct > 0 ? `−${pct}% ${what}` : 'stock — no trace relief';
}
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
      `L${v} · BW ${v} · ${relief(1 - TraceEngine.modemTransferFactor(v), 'trace per file copied')}`,
  },
  {
    slot: 'encryption',
    label: 'ENCRYPTION',
    max: CAPS.encryption,
    format: (v) =>
      `L${v} · ${relief(1 - TraceEngine.encryptionMitigation(v), 'trace against you')}`,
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

export function HardwareManager() {
  const hardware = usePlayerStore((s) => s.hardware);
  const upgradeHardware = usePlayerStore((s) => s.upgradeHardware);
  const hardwareUpgradeCost = usePlayerStore((s) => s.hardwareUpgradeCost);
  const credits = useGameStore((s) => s.credits);
  const deductCredits = useGameStore((s) => s.deductCredits);
  // A part has two prices: what it costs and what it costs to RUN. The second
  // used to appear only on the next invoice, which made every upgrade a
  // decision taken with half the information. Credit management itself lives
  // in the finance surface now — this screen quotes consequences, it does not
  // hand out money.
  const ownedUpkeep = Object.fromEntries(
    ROWS.map(({ slot }) => [slot, FinanceEngine.upkeepShareFor(hardware, slot)]),
  ) as Record<Slot, number>;
  const rentDelta = Object.fromEntries(
    ROWS.map(({ slot }) => [slot, FinanceEngine.upkeepDeltaFor(hardware, slot, CAPS)]),
  ) as Record<Slot, number>;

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
                  {/* The running cost of what is already installed. A part has
                      two prices and this row used to show only one of them. */}
                  {ownedUpkeep[slot] > 0 && (
                    <span className="text-muted"> · ¢{ownedUpkeep[slot].toLocaleString()}/cycle</span>
                  )}
                </div>
              </div>

              {atCap ? (
                <span className="type-micro text-primary-dim tracking-[0.18em] text-right pr-1">
                  ▪ MAX TIER
                </span>
              ) : (
                <div className="flex flex-col items-end gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleUpgrade(slot)}
                    disabled={!canAfford}
                    title={
                      canAfford
                        ? `Upgrade to tier ${value + 1} for ¢${cost.toLocaleString()} — and ¢${rentDelta[slot].toLocaleString()} more on every bill from then on.`
                        : `Needs ¢${cost.toLocaleString()} — you have ¢${credits.toLocaleString()}. It would also add ¢${rentDelta[slot].toLocaleString()} to every bill.`
                    }
                    className={[
                      'h-[24px] px-2 border text-[10px] tracking-widest tabular-nums transition-colors w-full',
                      canAfford
                        ? 'border-primary text-primary hover:bg-primary hover:text-background'
                        : 'border-border text-border-hot cursor-not-allowed',
                    ].join(' ')}
                  >
                    UP ¢{cost.toLocaleString()}
                  </button>
                  {/* The second price, stated before the click rather than
                      discovered on the next invoice. */}
                  <span
                    className="type-micro text-trace-warm tabular-nums"
                    title="Added to every future bill once installed — the part's running cost, not its purchase price."
                  >
                    +¢{rentDelta[slot].toLocaleString()}/cycle
                  </span>
                </div>
              )}
            </div>
          );
        })}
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
            {traceResist > 0
              ? `−${traceResist}% trace speed (live + escalation)`
              : 'none — stock silicon'}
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
