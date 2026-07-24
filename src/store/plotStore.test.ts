import { beforeEach, describe, it, expect } from 'vitest';
import { usePlotStore } from './plotStore';
import { useGameStore } from './gameStore';

/**
 * The plot scheduler-chain: startArc enqueues the opening; tickPlot fires due
 * beats (posting mail/news), enqueues successors, and never fires a beat twice.
 */
describe('plotStore — the Phantom Node arc', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset(); // also resets the plot + mail/news
  });

  const mailCount = () => useGameStore.getState().mail.length;

  it('does not run before it is started', () => {
    usePlotStore.getState().tickPlot(100000);
    expect(usePlotStore.getState().fired).toEqual([]);
  });

  it('startArc enqueues the opening beat (idempotent)', () => {
    usePlotStore.getState().startArc(0);
    expect(usePlotStore.getState().started).toBe(true);
    expect(usePlotStore.getState().pending).toHaveLength(1);
    usePlotStore.getState().startArc(0); // second call is a no-op
    expect(usePlotStore.getState().pending).toHaveLength(1);
  });

  it('fires the opening once its tick is crossed and enqueues the successor', () => {
    usePlotStore.getState().startArc(0);
    const runAt = usePlotStore.getState().pending[0]!.runAtTick;
    usePlotStore.getState().tickPlot(runAt);
    expect(usePlotStore.getState().fired).toContain('1.1');
    // 1.1 → schedules 1.2.
    expect(usePlotStore.getState().pending.some((b) => b.scene === 2)).toBe(true);
  });

  it('runs the whole chain to its end, posting mail along the way', () => {
    usePlotStore.getState().startArc(0);
    const before = mailCount();
    // Advance well past every scheduled beat.
    for (let t = 0; t <= 2000; t += 50) usePlotStore.getState().tickPlot(t);
    expect(usePlotStore.getState().fired).toEqual(
      expect.arrayContaining(['1.1', '1.2', '1.3']),
    );
    expect(mailCount()).toBeGreaterThan(before); // 1.2 + 1.3 post mail
  });

  it('never fires a beat twice (idempotent across repeated ticks)', () => {
    usePlotStore.getState().startArc(0);
    for (let i = 0; i < 3; i++) for (let t = 0; t <= 2000; t += 50) usePlotStore.getState().tickPlot(t);
    const fired = usePlotStore.getState().fired;
    expect(new Set(fired).size).toBe(fired.length); // no duplicates
    // Exactly the three opening beats, nothing repeated.
    expect(fired.filter((k) => k === '1.1')).toHaveLength(1);
  });
});
