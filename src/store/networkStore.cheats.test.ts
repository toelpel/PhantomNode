import { beforeEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';
import { useCheatStore } from './cheatStore';
import { useGameStore } from './gameStore';
import type { HackSession } from '../types/network';

/**
 * The session-facing debug hooks, asserted where a player would see them: the
 * trace stops climbing, a breach starts with a layer already gone, and a
 * seizure that should have taken the gateway does not.
 */

/** Minimal escalation fixture — the path only reads route + cleaned logs. */
function seedEscalation(route: string[], progress = 0) {
  useNetworkStore.setState({
    session: { id: 'sess-test', bounceRoute: route, logsCleaned: [] } as unknown as HackSession,
    trace: {
      active: true,
      progress,
      currentNodeIndex: route.length - 1,
      gatewaySeized: false,
    },
  });
}

describe('debug hooks — trace immunity', () => {
  beforeEach(() => {
    useCheatStore.getState().reset();
    useGameStore.setState({ clock: { tick: 100, speed: 1, paused: false } });
    useNetworkStore.setState({ session: null, currentTick: 100 });
  });

  it('freezes the escalation climb entirely while the window is open', () => {
    seedEscalation(['gateway', 'isp-a', 'corp-b']); // would climb +6/tick
    useCheatStore.setState({ traceImmuneUntilTick: 200 });

    useNetworkStore.getState().tickTraceEscalation();

    expect(useNetworkStore.getState().trace.progress).toBe(0);
  });

  it('the climb resumes the moment the window closes', () => {
    seedEscalation(['gateway', 'isp-a', 'corp-b']);
    useCheatStore.setState({ traceImmuneUntilTick: 100 }); // already lapsed at tick 100

    useNetworkStore.getState().tickTraceEscalation();

    expect(useNetworkStore.getState().trace.progress).toBe(6);
  });

  it('a window frozen into the session would outlive itself — it does not', () => {
    // The immunity is read live, per tick, rather than folded into the
    // session's trace speed at connect. Advancing the clock past the window has
    // to bite even though the session was started while it was open.
    seedEscalation(['gateway', 'isp-a']);
    useCheatStore.setState({ traceImmuneUntilTick: 105 });

    useNetworkStore.getState().tickTraceEscalation();
    expect(useNetworkStore.getState().trace.progress).toBe(0);

    useNetworkStore.setState({ currentTick: 110 });
    useNetworkStore.getState().tickTraceEscalation();
    expect(useNetworkStore.getState().trace.progress).toBeGreaterThan(0);
  });
});

describe('debug hooks — a banked life', () => {
  beforeEach(() => {
    useCheatStore.getState().reset();
    useGameStore.setState({ clock: { tick: 100, speed: 1, paused: false } });
    useNetworkStore.setState({ session: null, currentTick: 100 });
  });

  it('is spent instead of the gateway', () => {
    seedEscalation(['gateway', 'isp-a', 'corp-b'], 99);
    useCheatStore.setState({ extraLives: 1 });

    useNetworkStore.getState().tickTraceEscalation();

    const { trace } = useNetworkStore.getState();
    expect(trace.gatewaySeized).toBe(false);
    expect(trace.active).toBe(false);
    expect(useCheatStore.getState().extraLives).toBe(0);
  });

  it('only covers one seizure — the next one takes the box', () => {
    seedEscalation(['gateway', 'isp-a', 'corp-b'], 99);
    useCheatStore.setState({ extraLives: 1 });
    useNetworkStore.getState().tickTraceEscalation(); // life spent

    seedEscalation(['gateway', 'isp-a', 'corp-b'], 99);
    useNetworkStore.getState().tickTraceEscalation();

    expect(useNetworkStore.getState().trace.gatewaySeized).toBe(true);
  });

  it('without one, the seizure stands', () => {
    seedEscalation(['gateway', 'isp-a', 'corp-b'], 99);

    useNetworkStore.getState().tickTraceEscalation();

    expect(useNetworkStore.getState().trace.gatewaySeized).toBe(true);
  });
});

describe('debug hooks — layer skip', () => {
  beforeEach(() => {
    useCheatStore.getState().reset();
  });

  it('is spent at connect and lands on the session', () => {
    useCheatStore.setState({ pendingLayerSkips: 1 });
    const target = useNetworkStore
      .getState()
      .servers.find((s) => s.id !== 'gateway' && s.proxies > 0)!;

    useNetworkStore.setState({ selectedRoute: ['gateway', target.id] });
    useNetworkStore.getState().startHack(null, 100);

    expect(useNetworkStore.getState().session?.proxyLayersSkipped).toBe(1);
    expect(useCheatStore.getState().pendingLayerSkips).toBe(0);
  });

  it('a breach with nothing banked skips nothing', () => {
    const target = useNetworkStore
      .getState()
      .servers.find((s) => s.id !== 'gateway' && s.proxies > 0)!;

    useNetworkStore.setState({ selectedRoute: ['gateway', target.id] });
    useNetworkStore.getState().startHack(null, 100);

    expect(useNetworkStore.getState().session?.proxyLayersSkipped).toBe(0);
  });
});
