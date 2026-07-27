import { describe, it, expect } from 'vitest';
import { RequirementsEngine } from './RequirementsEngine';
import type { PlayerHardware, Software } from '../types/player';

const STARTER: PlayerHardware = {
  cpuSlots: 2,
  cpuLevel: 1,
  ramGb: 4,
  modemSpeed: 1,
  encryption: 1,
  scanner: 1,
  sensor: 0,
  gpu: 0,
  soundcard: 0,
  motion: 0,
};

function sw(partial: Partial<Software>): Software {
  return {
    id: 't',
    name: 'Tool',
    version: 1,
    category: 'proxy_bypass',
    cpuCost: 1,
    price: 100,
    description: '',
    ...partial,
  };
}

describe('RequirementsEngine.capacity', () => {
  it('cpu is slots × level', () => {
    expect(RequirementsEngine.capacity(STARTER).cpu).toBe(2);
    expect(
      RequirementsEngine.capacity({ ...STARTER, cpuSlots: 4, cpuLevel: 3 }).cpu,
    ).toBe(12);
  });

  it('ram/bandwidth/gpu map straight through', () => {
    const cap = RequirementsEngine.capacity({
      ...STARTER,
      ramGb: 16,
      modemSpeed: 3,
      gpu: 2,
    });
    expect(cap).toMatchObject({ ram: 16, bandwidth: 3, gpu: 2 });
  });

  it('treats a missing gpu field as 0 (legacy save)', () => {
    const legacy = { ...STARTER } as Omit<PlayerHardware, 'gpu'> & { gpu?: number };
    delete legacy.gpu;
    expect(RequirementsEngine.capacity(legacy as PlayerHardware).gpu).toBe(0);
  });
});

describe('RequirementsEngine.demands', () => {
  it('always lists cpu, omits zero/absent axes', () => {
    expect(RequirementsEngine.demands(sw({ cpuCost: 3 }))).toEqual({ cpu: 3 });
  });

  it('includes ram/bw/gpu only when set', () => {
    expect(
      RequirementsEngine.demands(
        sw({ cpuCost: 4, ramCost: 16, bwCost: 2, gpuCost: 2 }),
      ),
    ).toEqual({ cpu: 4, ram: 16, bandwidth: 2, gpu: 2 });
  });
});

describe('RequirementsEngine.check / canRun', () => {
  it('a starter box runs a plain CPU-1 tool', () => {
    const c = RequirementsEngine.check(sw({ cpuCost: 1 }), STARTER);
    expect(c.met).toBe(true);
    expect(c.failing).toHaveLength(0);
  });

  it('flags the CPU axis when compute is short', () => {
    const c = RequirementsEngine.check(sw({ cpuCost: 4 }), STARTER);
    expect(c.met).toBe(false);
    expect(c.failing.map((f) => f.axis)).toEqual(['cpu']);
    expect(c.failing[0]).toMatchObject({ need: 4, have: 2 });
  });

  it('reports every failing axis at once', () => {
    const c = RequirementsEngine.check(
      sw({ cpuCost: 4, ramCost: 16, gpuCost: 2 }),
      STARTER,
    );
    expect(c.met).toBe(false);
    expect(c.failing.map((f) => f.axis).sort()).toEqual(['cpu', 'gpu', 'ram']);
  });

  it('passes once every axis is supplied exactly', () => {
    const hw: PlayerHardware = {
      ...STARTER,
      cpuSlots: 2,
      cpuLevel: 2,
      ramGb: 16,
      gpu: 2,
    };
    expect(
      RequirementsEngine.canRun(sw({ cpuCost: 4, ramCost: 16, gpuCost: 2 }), hw),
    ).toBe(true);
  });

  it('a GPU-less gateway cannot run a GPU tool even with spare CPU', () => {
    const hw: PlayerHardware = { ...STARTER, cpuSlots: 8, cpuLevel: 5 };
    expect(RequirementsEngine.canRun(sw({ cpuCost: 2, gpuCost: 1 }), hw)).toBe(
      false,
    );
  });
});
