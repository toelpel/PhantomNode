import { useGameStore } from '../../store/gameStore';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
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

function bar(level: number, max: number, scale: number = 5) {
  const fillCount = Math.min(scale, Math.round((level / max) * scale));
  return '■'.repeat(fillCount) + '□'.repeat(scale - fillCount);
}

export function HardwareManager() {
  const hardware = usePlayerStore((s) => s.hardware);
  const upgradeHardware = usePlayerStore((s) => s.upgradeHardware);
  const hardwareUpgradeCost = usePlayerStore((s) => s.hardwareUpgradeCost);
  const credits = useGameStore((s) => s.credits);
  const deductCredits = useGameStore((s) => s.deductCredits);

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
            <div
              key={slot}
              className="flex items-center justify-between gap-3 border border-border bg-background p-2"
            >
              <div className="w-24 text-muted tracking-widest">{label}</div>
              <div className="text-accent tracking-widest tabular-nums w-16">
                {bar(value, max)}
              </div>
              <div className="flex-1 text-primary tabular-nums">{format(value)}</div>
              {atCap ? (
                <span className="text-[10px] text-muted tracking-widest w-[120px] text-right">
                  [MAX TIER]
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleUpgrade(slot)}
                  className={[
                    'px-2 py-0.5 border text-[10px] tracking-widest w-[120px] text-right',
                    canAfford
                      ? 'border-primary text-primary hover:bg-primary hover:text-background'
                      : 'border-border text-muted',
                  ].join(' ')}
                >
                  UP ¢{cost.toLocaleString()}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="border-t border-border pt-2 text-[10px] text-muted flex-shrink-0">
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
