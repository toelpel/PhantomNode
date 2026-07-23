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

describe('debug hooks — a layer skip is never burnt for nothing', () => {
  beforeEach(() => {
    useCheatStore.getState().reset();
    useGameStore.setState({ clock: { tick: 100, speed: 1, paused: false } });
  });

  const proxied = () =>
    useNetworkStore.getState().servers.find((s) => s.id !== 'gateway' && s.proxies > 0)!;

  it('is not spent on a host with no front door to thin', () => {
    // Every host in the shipped world is proxied, so this case is constructed
    // rather than found. An `if (!bare) return` here would have been a test
    // that always passes without asserting anything.
    const bare = { ...proxied(), id: 'bare-host', proxies: 0 };
    useNetworkStore.setState({
      servers: [...useNetworkStore.getState().servers, bare],
      selectedRoute: ['gateway', bare.id],
    });
    useCheatStore.setState({ pendingLayerSkips: 1 });

    useNetworkStore.getState().startHack(null, 100);

    expect(useNetworkStore.getState().session?.targetServerId).toBe('bare-host');
    expect(useCheatStore.getState().pendingLayerSkips).toBe(1);
    expect(useNetworkStore.getState().session?.proxyLayersSkipped).toBe(0);
  });

  it('is not spent when a foothold skips the front door entirely', () => {
    // Connecting jumps straight to `access`, so ProxyBreaker never mounts.
    // Charging here would burn a code the player never got to use.
    const target = proxied();
    useNetworkStore.setState({
      selectedRoute: ['gateway', target.id],
      servers: useNetworkStore.getState().servers.map((s) =>
        s.id === target.id
          ? { ...s, backdoor: { plantedTick: 100, expiresTick: 600 } }
          : s,
      ),
    });
    useCheatStore.setState({ pendingLayerSkips: 1 });

    useNetworkStore.getState().startHack(null, 100);

    expect(useNetworkStore.getState().session?.skipBypass).toBe(true);
    expect(useCheatStore.getState().pendingLayerSkips).toBe(1);
  });
});

describe('debug hooks — immunity holds the discrete penalties too', () => {
  beforeEach(() => {
    useCheatStore.getState().reset();
    useGameStore.setState({ clock: { tick: 100, speed: 1, paused: false } });
    useNetworkStore.setState({ currentTick: 100 });
  });

  const liveSession = (progress = 0) =>
    useNetworkStore.setState({
      session: {
        id: 'sess-bump',
        bounceRoute: ['gateway', 'isp-a'],
        logsCleaned: [],
        traceProgress: progress,
        connected: true,
      } as unknown as HackSession,
    });

  it('a fumbled minigame does not move the trace while the window is open', () => {
    // The bug this pins: freezing only the per-tick climb left every discrete
    // penalty running, and a player watching "the trace stops climbing" saw it
    // go 0 → 40% mid-window. bumpTrace is the single chokepoint for all of
    // them — wrong glyphs, timed-out layers, password misses, download spikes,
    // sentinel surges, honeypots — so it is where this has to hold.
    liveSession(0);
    useCheatStore.setState({ traceImmuneUntilTick: 500 });

    useNetworkStore.getState().bumpTrace(10);
    useNetworkStore.getState().bumpTrace(8);

    expect(useNetworkStore.getState().session!.traceProgress).toBe(0);
  });

  it('and they land normally the moment it closes', () => {
    liveSession(0);
    useCheatStore.setState({ traceImmuneUntilTick: 100 }); // lapsed at tick 100

    useNetworkStore.getState().bumpTrace(10);

    expect(useNetworkStore.getState().session!.traceProgress).toBe(10);
  });

  it('with no window armed at all, nothing changes about the old behaviour', () => {
    liveSession(5);
    useNetworkStore.getState().bumpTrace(12);
    expect(useNetworkStore.getState().session!.traceProgress).toBe(17);
  });
});
