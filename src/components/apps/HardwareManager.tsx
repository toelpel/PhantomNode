import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { SoundEngine } from '../../engine/SoundEngine';
import {
  DiscoveryEngine,
  SCANNER_RANGE_BY_LEVEL,
  SCANNER_PROBE_TICKS_BY_LEVEL,
} from '../../engine/DiscoveryEngine';
import type { PlayerHardware } from '../../types/player';
import { HARDWARE_CAPS } from '../../store/playerStore';
import { MAX_LOADOUT_SLOTS } from '../../engine/LoadoutEngine';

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
  { slot: 'modemSpeed', label: 'MODEM', max: CAPS.modemSpeed, format: (v) => `Level ${v}` },
  { slot: 'encryption', label: 'ENCRYPTION', max: CAPS.encryption, format: (v) => `Level ${v}` },
  {
    slot: 'scanner',
    label: 'SCANNER',
    max: CAPS.scanner,
    format: (v) =>
      `L${v} · ${SCANNER_RANGE_BY_LEVEL[v] ?? 1}-hop reach · ${SCANNER_PROBE_TICKS_BY_LEVEL[v] ?? 30}t probe`,
  },
];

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
  };

  const ramFactor = Math.log2(hardware.ramGb) + 1;
  const hackSpeed = Math.round(
    (hardware.cpuLevel * hardware.modemSpeed * 25 + ramFactor * 8) - 60,
  );
  const traceResist = Math.round(hardware.encryption * 20);
  const toolCap = Math.floor(hardware.ramGb / 4);

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <div className="border-b border-border pb-2 mb-3">
        <div className="flex items-center justify-between">
          <span className="text-primary tracking-[0.2em]">
            GATEWAY HARDWARE
          </span>
          <span className="text-muted text-[10px]">TRINITY MK.II</span>
        </div>
      </div>

      <div className="space-y-2 mb-4">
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

      <div className="border-t border-border pt-2 text-[10px] text-muted">
        <div className="text-primary tracking-widest mb-1">PERFORMANCE</div>
        <div className="flex justify-between">
          <span>Hack speed</span>
          <span className="text-accent">
            {hackSpeed > 0 ? '+' : ''}
            {hackSpeed}% vs default
          </span>
        </div>
        <div className="flex justify-between">
          <span>Trace resist</span>
          <span className="text-accent">+{traceResist}%</span>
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
      </div>
    </div>
  );
}
