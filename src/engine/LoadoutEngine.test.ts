import { describe, it, expect } from 'vitest';
import { LoadoutEngine, MAX_LOADOUT_SLOTS } from './LoadoutEngine';
import type { PlayerHardware, Software, SoftwareCategory } from '../types/player';

const hw = (over: Partial<PlayerHardware> = {}): PlayerHardware => ({
  cpuSlots: 2,
  cpuLevel: 4,
  ramGb: 8,
  modemSpeed: 4,
  encryption: 1,
  scanner: 1,
  sensor: 0,
  gpu: 0,
  soundcard: 0,
  ...over,
});

const sw = (
  id: string,
  category: SoftwareCategory,
  version: number,
  over: Partial<Software> = {},
): Software => ({
  id,
  name: id,
  version,
  category,
  cpuCost: 1,
  price: 0,
  description: '',
  ...over,
});

describe('LoadoutEngine slots + validate', () => {
  it('a tool claims one slot; total is the tool count', () => {
    expect(LoadoutEngine.slotsCost(sw('a', 'proxy_bypass', 1))).toBe(1);
    expect(LoadoutEngine.totalSlots([sw('a', 'proxy_bypass', 1), sw('b', 'lan', 1)])).toBe(2);
  });

  it('the cap is cpuSlots, floored at 1 and hard-capped at MAX_LOADOUT_SLOTS', () => {
    expect(LoadoutEngine.capFor(hw({ cpuSlots: 3 }))).toBe(3);
    expect(LoadoutEngine.capFor(hw({ cpuSlots: 0 }))).toBe(1);
    // Buying slots past the cap doesn't add tool slots — the decision survives.
    expect(LoadoutEngine.capFor(hw({ cpuSlots: 12 }))).toBe(MAX_LOADOUT_SLOTS);
  });

  it('the constraint still bites at max hardware (fewer slots than tool categories)', () => {
    // There are 9 SoftwareCategory kinds; the cap must stay below that so a
    // maxed gateway can never bring one of everything.
    const CATEGORY_COUNT = 9;
    expect(MAX_LOADOUT_SLOTS).toBeLessThan(CATEGORY_COUNT);
    expect(LoadoutEngine.capFor(hw({ cpuSlots: 999 }))).toBe(MAX_LOADOUT_SLOTS);
  });

  it('validates a kit against the slot budget', () => {
    const two = [sw('a', 'proxy_bypass', 1), sw('b', 'password_cracker', 1)];
    expect(LoadoutEngine.validate(two, hw({ cpuSlots: 2 }))).toEqual({
      valid: true,
      slotsUsed: 2,
      cap: 2,
    });
    const three = [...two, sw('c', 'file_copier', 1)];
    const over = LoadoutEngine.validate(three, hw({ cpuSlots: 2 }));
    expect(over.valid).toBe(false);
    expect(over.slotsUsed).toBe(3);
    expect(over.cap).toBe(2);
  });
});

describe('LoadoutEngine.defaultLoadout', () => {
  const catalog = [
    sw('proxy1', 'proxy_bypass', 1),
    sw('proxy2', 'proxy_bypass', 2), // best proxy
    sw('pw1', 'password_cracker', 1),
    sw('file1', 'file_copier', 1),
  ];

  it('picks the best runnable tool per category, priority-ordered, up to the cap', () => {
    const kit = LoadoutEngine.defaultLoadout(catalog, hw({ cpuSlots: 2 }));
    expect(kit).toHaveLength(2); // capped at 2
    expect(kit[0]).toEqual({ category: 'proxy_bypass', toolId: 'proxy2' }); // best version
    expect(kit[1]).toEqual({ category: 'password_cracker', toolId: 'pw1' });
    // file_copier is lower priority and the cap is spent — left behind.
    expect(kit.some((l) => l.toolId === 'file1')).toBe(false);
  });

  it('excludes tools the gateway cannot run', () => {
    const gpuTool = sw('gpuX', 'ai_disrupter', 1, { gpuCost: 3 });
    const kit = LoadoutEngine.defaultLoadout([gpuTool], hw({ gpu: 0, cpuSlots: 4 }));
    expect(kit).toHaveLength(0); // needs a GPU the starter box lacks
  });

  it('brings more tools when the cap is larger', () => {
    const kit = LoadoutEngine.defaultLoadout(catalog, hw({ cpuSlots: 4 }));
    expect(kit).toHaveLength(3); // proxy + password + file
  });
});
