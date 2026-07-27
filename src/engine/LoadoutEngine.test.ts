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
  motion: 0,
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

describe('LoadoutEngine.bestRunnable', () => {
  it('offers one tool per category — the newest, never an older copy', () => {
    const owned = [
      sw('proxy1', 'proxy_bypass', 1),
      sw('proxy2', 'proxy_bypass', 2),
      sw('proxy3', 'proxy_bypass', 3),
      sw('pw1', 'password_cracker', 1),
    ];
    const best = LoadoutEngine.bestRunnable(owned, hw());
    expect(best.map((s) => s.id)).toEqual(['proxy3', 'pw1']);
  });

  it('falls back to the newest version the gateway can actually RUN', () => {
    const owned = [
      sw('pw2', 'password_cracker', 2),
      sw('pw4', 'password_cracker', 4, { gpuCost: 2 }), // needs a GPU
    ];
    expect(LoadoutEngine.bestRunnable(owned, hw({ gpu: 0 })).map((s) => s.id)).toEqual(['pw2']);
    expect(LoadoutEngine.bestRunnable(owned, hw({ gpu: 2 })).map((s) => s.id)).toEqual(['pw4']);
  });

  it('is priority-ordered, so the picker reads the same every time', () => {
    const owned = [
      sw('lan1', 'lan', 1),
      sw('file1', 'file_copier', 1),
      sw('proxy1', 'proxy_bypass', 1),
    ];
    // Purchase order is lan → file → proxy; the picker shows front-door first.
    expect(LoadoutEngine.bestRunnable(owned, hw()).map((s) => s.id)).toEqual([
      'proxy1',
      'file1',
      'lan1',
    ]);
  });
});

describe('LoadoutEngine.normalize', () => {
  const owned = [
    sw('proxy1', 'proxy_bypass', 1),
    sw('proxy2', 'proxy_bypass', 2),
    sw('pw1', 'password_cracker', 1),
  ];

  it('upgrades a kit saved before the newer build was bought', () => {
    const stale = [{ category: 'proxy_bypass' as SoftwareCategory, toolId: 'proxy1' }];
    expect(LoadoutEngine.normalize(stale, owned, hw())).toEqual([
      { category: 'proxy_bypass', toolId: 'proxy2' },
    ]);
  });

  it('collapses two versions of one tool into a single slot', () => {
    // Carrying both is a dead slot: usableSoftware only reaches for the newest.
    const doubled = [
      { category: 'proxy_bypass' as SoftwareCategory, toolId: 'proxy1' },
      { category: 'proxy_bypass' as SoftwareCategory, toolId: 'proxy2' },
      { category: 'password_cracker' as SoftwareCategory, toolId: 'pw1' },
    ];
    expect(LoadoutEngine.normalize(doubled, owned, hw())).toEqual([
      { category: 'proxy_bypass', toolId: 'proxy2' },
      { category: 'password_cracker', toolId: 'pw1' },
    ]);
  });

  it('drops entries the gateway can no longer run, and is idempotent', () => {
    const gpuOnly = [sw('ai2', 'ai_disrupter', 2, { gpuCost: 3 })];
    const kit = [{ category: 'ai_disrupter' as SoftwareCategory, toolId: 'ai2' }];
    expect(LoadoutEngine.normalize(kit, gpuOnly, hw({ gpu: 0 }))).toEqual([]);

    const once = LoadoutEngine.normalize(kit, owned, hw());
    expect(LoadoutEngine.normalize(once, owned, hw())).toEqual(once);
  });

  it('keeps the player’s own ordering of the categories they chose', () => {
    const kit = [
      { category: 'password_cracker' as SoftwareCategory, toolId: 'pw1' },
      { category: 'proxy_bypass' as SoftwareCategory, toolId: 'proxy1' },
    ];
    expect(LoadoutEngine.normalize(kit, owned, hw()).map((l) => l.category)).toEqual([
      'password_cracker',
      'proxy_bypass',
    ]);
  });
});

describe('LoadoutEngine instrument categories', () => {
  const owned = [
    sw('proxy1', 'proxy_bypass', 1),
    sw('pw1', 'password_cracker', 1),
    sw('copy1', 'file_copier', 1),
    sw('log1', 'log_deleter', 1),
  ];
  const tracker = sw('trace2', 'trace_tracker', 2);
  const kit = [...owned, tracker];

  it('never offers an instrument a loadout slot', () => {
    // The Trace-Tracker works from the moment it's owned (playerStore
    // .traceFidelity reads it directly), so letting it into the picker would
    // create a trap: a slot spent for nothing. Guarded here because re-adding
    // the category to DEFAULT_PRIORITY is exactly the edit that would do it.
    const best = LoadoutEngine.bestRunnable(kit, hw({ cpuSlots: 4 }));
    expect(best.map((s) => s.category)).not.toContain('trace_tracker');
  });

  it('leaves an instrument out of the auto-filled default kit', () => {
    const def = LoadoutEngine.defaultLoadout(kit, hw({ cpuSlots: 4 }));
    expect(def.map((l) => l.category)).not.toContain('trace_tracker');
  });

  it('drops an instrument out of a kit saved before the rule existed', () => {
    const legacy = [
      { category: 'trace_tracker' as SoftwareCategory, toolId: 'trace2' },
      { category: 'proxy_bypass' as SoftwareCategory, toolId: 'proxy1' },
    ];
    const out = LoadoutEngine.normalize(legacy, kit, hw());
    expect(out.map((l) => l.category)).toEqual(['proxy_bypass']);
  });

  it('does not starve the real tools — the freed slot goes to a payload', () => {
    const withTracker = LoadoutEngine.defaultLoadout(kit, hw({ cpuSlots: 4 }));
    const withoutTracker = LoadoutEngine.defaultLoadout(owned, hw({ cpuSlots: 4 }));
    expect(withTracker).toEqual(withoutTracker);
  });
});
