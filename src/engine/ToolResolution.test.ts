import { describe, it, expect } from 'vitest';
import { ToolResolution, CATEGORY_META } from './ToolResolution';
import type { Software } from '../types/player';
import { SOFTWARE_CATALOG } from '../data/software';

function tool(over: Partial<Software>): Software {
  return {
    id: 't',
    name: 'T',
    version: 1,
    category: 'password_cracker',
    cpuCost: 1,
    price: 0,
    description: '',
    ...over,
  };
}

describe('ToolResolution — role/class/detection resolution', () => {
  it('falls back to the family default and honours a per-tool override', () => {
    const speedFamily = tool({ category: 'password_cracker' });
    expect(ToolResolution.roleOf(speedFamily)).toBe('speed');
    const gateFamily = tool({ category: 'bank_tool' });
    expect(ToolResolution.roleOf(gateFamily)).toBe('gate');
    const overridden = tool({ category: 'password_cracker', versionRole: 'gate' });
    expect(ToolResolution.roleOf(overridden)).toBe('gate');
  });

  it('every catalog category has metadata', () => {
    for (const cat of Object.keys(CATEGORY_META)) {
      const m = CATEGORY_META[cat as keyof typeof CATEGORY_META];
      expect(['gate', 'speed', 'both']).toContain(m.role);
      expect(['guaranteed', 'gamble']).toContain(m.resolveClass);
      expect(['loud', 'quiet']).toContain(m.detection);
    }
  });
});

describe('ToolResolution — gate role (buys reach)', () => {
  const gate = (version: number) => tool({ category: 'bank_tool', version });

  it('passes at or below the target level, fails above it', () => {
    expect(ToolResolution.resolve(gate(3), 3).passes).toBe(true); // at level
    expect(ToolResolution.resolve(gate(4), 3).passes).toBe(true); // over level
    expect(ToolResolution.resolve(gate(2), 3).passes).toBe(false); // under level
  });

  it('under-levelling is flagged and wastes exposure', () => {
    const v = ToolResolution.resolve(gate(2), 3);
    expect(v.underLevelled).toBe(true);
    expect(v.applies).toBe(false);
    expect(v.wastedExposure).toBe(true);
  });

  it('a gate has no tempo component — margin never speeds it up', () => {
    expect(ToolResolution.resolve(gate(5), 1).speedFactor).toBe(1);
  });
});

describe('ToolResolution — speed role (buys tempo)', () => {
  const speed = (version: number) => tool({ category: 'proxy_bypass', version });

  it('always passes regardless of level (OUTCLASS is the separate skip path)', () => {
    expect(ToolResolution.resolve(speed(1), 5).passes).toBe(true);
    expect(ToolResolution.resolve(speed(5), 1).passes).toBe(true);
  });

  it('progress-per-tick scales up with the over-level margin', () => {
    const atLevel = ToolResolution.resolve(speed(3), 3).speedFactor;
    const overOne = ToolResolution.resolve(speed(4), 3).speedFactor;
    const overTwo = ToolResolution.resolve(speed(5), 3).speedFactor;
    expect(atLevel).toBe(1);
    expect(overOne).toBeGreaterThan(atLevel);
    expect(overTwo).toBeGreaterThan(overOne);
  });

  it('an under-levelled speed tool still resolves but crawls, floored', () => {
    const v = ToolResolution.resolve(speed(1), 5);
    expect(v.applies).toBe(true); // still works
    expect(v.speedFactor).toBeLessThan(1); // slower
    expect(v.speedFactor).toBeGreaterThanOrEqual(0.5); // never below the floor
  });
});

describe('ToolResolution — both role (gate AND speed, the Decrypter)', () => {
  const both = (version: number) => tool({ category: 'lan', version });

  it('fails below level like a gate', () => {
    expect(ToolResolution.resolve(both(2), 3).passes).toBe(false);
    expect(ToolResolution.resolve(both(2), 3).underLevelled).toBe(true);
  });

  it('over-level margin sets its speed like a speed tool', () => {
    const atLevel = ToolResolution.resolve(both(3), 3);
    const overTwo = ToolResolution.resolve(both(5), 3);
    expect(atLevel.passes).toBe(true);
    expect(atLevel.speedFactor).toBe(1);
    expect(overTwo.speedFactor).toBeGreaterThan(atLevel.speedFactor);
  });
});

describe('ToolResolution — guaranteed vs gamble pair', () => {
  const guaranteed = tool({ category: 'password_cracker', version: 4 }); // Password-Cracker
  const gamble = tool({ category: 'password_cracker', version: 2, resolveClass: 'gamble' }); // Dictionary-Hacker

  it('the guaranteed tool always resolves on any target', () => {
    expect(ToolResolution.resolve(guaranteed, 5).applies).toBe(true);
    expect(ToolResolution.resolve(guaranteed, 1).applies).toBe(true);
  });

  it('the gamble tool only lands on a target soft enough for it', () => {
    expect(ToolResolution.resolve(gamble, 2).applies).toBe(true); // at its version
    expect(ToolResolution.resolve(gamble, 1).applies).toBe(true); // softer
    const missed = ToolResolution.resolve(gamble, 4); // too hard
    expect(missed.applies).toBe(false);
    expect(missed.eligible).toBe(false);
    expect(missed.wastedExposure).toBe(true); // the bet cost exposure
  });

  it('the real catalog carries exactly the Dictionary-Hacker as the gamble', () => {
    const gambles = SOFTWARE_CATALOG.filter(
      (s) => ToolResolution.resolveClassOf(s) === 'gamble',
    );
    expect(gambles.map((s) => s.id)).toEqual(['dict-hacker']);
  });
});
