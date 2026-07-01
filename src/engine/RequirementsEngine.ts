import type { PlayerHardware, Software } from '../types/player';

/**
 * Hardware requirement system. A tool is only usable if the gateway SUPPLIES
 * at least as much as the tool DEMANDS on every axis it cares about. This is
 * pure math — the store decides what to do with the verdict (grey out a hack's
 * tool, red-flag a store item, gate a purchase dialog).
 *
 * Axis → gateway capacity:
 *   cpu       = cpuSlots × cpuLevel   (total compute budget)
 *   ram       = ramGb                 (working memory, GB)
 *   bandwidth = modemSpeed            (throughput tier)
 *   gpu       = gpu                   (discrete GPU tier, 0 on a starter box)
 */
export type ReqAxis = 'cpu' | 'ram' | 'bandwidth' | 'gpu';

export interface AxisCheck {
  axis: ReqAxis;
  label: string;
  need: number;
  have: number;
  ok: boolean;
}

export interface RequirementCheck {
  /** True when the gateway meets every demanded axis. */
  met: boolean;
  /** One entry per axis the tool actually demands (CPU is always present). */
  axes: AxisCheck[];
  /** The subset of `axes` the gateway falls short on. */
  failing: AxisCheck[];
}

const AXIS_LABEL: Record<ReqAxis, string> = {
  cpu: 'CPU',
  ram: 'RAM',
  bandwidth: 'BW',
  gpu: 'GPU',
};

export const RequirementsEngine = {
  AXIS_LABEL,

  /** What the gateway can supply on each axis. */
  capacity(hw: PlayerHardware): Record<ReqAxis, number> {
    return {
      cpu: hw.cpuSlots * hw.cpuLevel,
      ram: hw.ramGb,
      bandwidth: hw.modemSpeed,
      gpu: hw.gpu ?? 0,
    };
  },

  /** What a tool demands. CPU is always listed; the rest only when > 0. */
  demands(sw: Software): Partial<Record<ReqAxis, number>> {
    const d: Partial<Record<ReqAxis, number>> = { cpu: sw.cpuCost };
    if (sw.ramCost) d.ram = sw.ramCost;
    if (sw.bwCost) d.bandwidth = sw.bwCost;
    if (sw.gpuCost) d.gpu = sw.gpuCost;
    return d;
  },

  check(sw: Software, hw: PlayerHardware): RequirementCheck {
    const cap = this.capacity(hw);
    const demands = this.demands(sw);
    const axes: AxisCheck[] = (Object.keys(demands) as ReqAxis[]).map((axis) => {
      const need = demands[axis] ?? 0;
      const have = cap[axis];
      return { axis, label: AXIS_LABEL[axis], need, have, ok: have >= need };
    });
    const failing = axes.filter((a) => !a.ok);
    return { met: failing.length === 0, axes, failing };
  },

  /** Can the given gateway actually run this tool right now? */
  canRun(sw: Software, hw: PlayerHardware): boolean {
    return this.check(sw, hw).met;
  },
};
