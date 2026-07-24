import { describe, it, expect } from 'vitest';
import { PlotEngine } from './PlotEngine';

describe('PlotEngine', () => {
  it('keys an (act, scene) stably', () => {
    expect(PlotEngine.key(1, 2)).toBe('1.2');
  });

  it('schedules at tick + delay + deterministic jitter', () => {
    const a = PlotEngine.schedule(1, 1, 100, 50, 40, 777);
    const b = PlotEngine.schedule(1, 1, 100, 50, 40, 777);
    expect(a.runAtTick).toBe(b.runAtTick); // deterministic
    expect(a.runAtTick).toBeGreaterThanOrEqual(150);
    expect(a.runAtTick).toBeLessThan(150 + 40);
  });

  it('a different seed jitters differently (usually)', () => {
    // Across a spread of scenes the two seeds must not produce identical timing.
    const one = [1, 2, 3, 4, 5].map((s) => PlotEngine.schedule(1, s, 0, 100, 80, 1).runAtTick);
    const two = [1, 2, 3, 4, 5].map((s) => PlotEngine.schedule(1, s, 0, 100, 80, 2).runAtTick);
    expect(one).not.toEqual(two);
  });

  it('reports only the beats whose time has come', () => {
    const pending = [
      { act: 1, scene: 1, runAtTick: 100 },
      { act: 1, scene: 2, runAtTick: 300 },
    ];
    expect(PlotEngine.due(pending, 150).map((b) => b.scene)).toEqual([1]);
    expect(PlotEngine.due(pending, 300).map((b) => b.scene)).toEqual([1, 2]);
    expect(PlotEngine.due(pending, 50)).toEqual([]);
  });
});
