import { describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';
import { usePlayerStore } from './playerStore';
import { DiscoveryEngine } from '../engine/DiscoveryEngine';

/**
 * The probe has TWO drivers:
 *   - `tickProbe(nextTick)` completes it based on game ticks, respecting speed.
 *   - `advanceProbe(deltaMs)` accumulates a wall-clock heartbeat so the visual
 *     ring can animate smoothly between game ticks.
 *
 * The ring reads `elapsedMs / (durationTicks * 500)`. The 500 assumes 1× speed
 * (one tick every 500ms). At 2× / 4× the tick-driver finishes the probe in
 * half / a quarter of the wall-clock time, so the heartbeat MUST inflate its
 * accumulation by the current speed — otherwise the ring stalls out at 50% /
 * 25% and never catches up before it is torn down.
 *
 * The multiplication happens at the CALL SITE (NetMap.tsx), not inside
 * `advanceProbe` — the store stays speed-agnostic and can be driven by tests
 * or future callers on their own time base.
 */
describe('probe visual advance', () => {
  const seedGhost = (): string => {
    // Pick a ghost inside the L1 scanner range so `startProbe` accepts it.
    const st = useNetworkStore.getState();
    const range = DiscoveryEngine.rangeForLevel(
      usePlayerStore.getState().hardware.scanner,
    );
    const ghosts = DiscoveryEngine.computeGhosts(
      st.servers,
      new Set(st.discoveredServerIds),
      range,
    );
    const [id] = ghosts;
    if (!id) throw new Error('no ghost within scanner range at boot');
    return id;
  };

  it('accumulates the delta straight into elapsedMs', () => {
    const id = seedGhost();
    expect(useNetworkStore.getState().startProbe(id, 0)).toBe(true);
    useNetworkStore.getState().advanceProbe(240);
    expect(useNetworkStore.getState().probe?.elapsedMs).toBe(240);
  });

  it('completes when elapsedMs reaches durationTicks * 500', () => {
    const id = seedGhost();
    useNetworkStore.getState().startProbe(id, 0);
    const dur = useNetworkStore.getState().probe!.durationTicks;
    useNetworkStore.getState().advanceProbe(dur * 500);
    expect(useNetworkStore.getState().probe).toBeNull();
    expect(useNetworkStore.getState().discoveredServerIds).toContain(id);
  });

  it(
    'reaches 100% in half the wall-clock time at 2× when the caller scales the delta',
    () => {
      const id = seedGhost();
      useNetworkStore.getState().startProbe(id, 0);
      const dur = useNetworkStore.getState().probe!.durationTicks;
      const totalMs = dur * 500;

      // Simulate the NetMap heartbeat at 2×: half the wall-clock budget with
      // the delta multiplied by the live speed. Ring must now read complete.
      const halfBudget = totalMs / 2;
      useNetworkStore.getState().advanceProbe(halfBudget * 2);

      expect(useNetworkStore.getState().probe).toBeNull();
      expect(useNetworkStore.getState().discoveredServerIds).toContain(id);
    },
  );

  it(
    'reaches 100% in a quarter of the wall-clock time at 4×',
    () => {
      const id = seedGhost();
      useNetworkStore.getState().startProbe(id, 0);
      const dur = useNetworkStore.getState().probe!.durationTicks;
      const totalMs = dur * 500;

      const quarter = totalMs / 4;
      useNetworkStore.getState().advanceProbe(quarter * 4);

      expect(useNetworkStore.getState().probe).toBeNull();
    },
  );

  it(
    'without the speed multiplier a 4× wall-clock budget only fills 25%',
    () => {
      // The regression case. If a future refactor drops the callsite scaling,
      // the ring reads a quarter of full at the moment `tickProbe` completes
      // the probe out from under it — exactly the bug this test guards.
      const id = seedGhost();
      useNetworkStore.getState().startProbe(id, 0);
      const dur = useNetworkStore.getState().probe!.durationTicks;
      const totalMs = dur * 500;

      // 4× would tickProbe-complete in totalMs / 4; without scaling, the
      // heartbeat only had totalMs / 4 to accumulate.
      useNetworkStore.getState().advanceProbe(totalMs / 4);

      const probe = useNetworkStore.getState().probe;
      expect(probe).not.toBeNull();
      const frac = probe!.elapsedMs / totalMs;
      expect(frac).toBeCloseTo(0.25, 2);
    },
  );
});
