import { beforeEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';
import type { HackSession } from '../types/network';

/**
 * The back-hack counterplay: after a forced disconnect the trace closes in, but
 * the bounce session persists, so the player can retreat through it and scrub
 * each hop. Every scrubbed hop slows the next tick; clearing the whole route
 * shakes the trace off (gateway safe). These tests pin that loop.
 */

// Minimal session — the escalation path only reads bounceRoute + logsCleaned.
function seedEscalation(route: string[], logsCleaned: string[] = []) {
  const session = {
    id: 'sess-test',
    bounceRoute: route,
    logsCleaned,
  } as unknown as HackSession;
  useNetworkStore.setState({
    session,
    trace: {
      active: true,
      progress: 0,
      currentNodeIndex: route.length - 1,
      gatewaySeized: false,
    },
  });
}

describe('networkStore escalation counterplay (back-hack)', () => {
  beforeEach(() => {
    useNetworkStore.setState({ session: null });
  });

  it('climbs by 3% per still-dirty hop each tick', () => {
    seedEscalation(['gateway', 'isp-a', 'corp-b']); // 2 dirty hops
    useNetworkStore.getState().tickTraceEscalation();
    expect(useNetworkStore.getState().trace.progress).toBe(6); // 3 × 2
  });

  it('back-hacks the outermost (target-side) hop first', () => {
    seedEscalation(['gateway', 'isp-a', 'corp-b']);
    useNetworkStore.getState().backHackHop();
    // corp-b is the target/outermost node — scrubbed first.
    expect(useNetworkStore.getState().session!.logsCleaned).toEqual(['corp-b']);
  });

  it('a scrubbed hop measurably slows the next tick', () => {
    seedEscalation(['gateway', 'isp-a', 'corp-b']); // 2 dirty → +6/tick
    useNetworkStore.getState().backHackHop(); // now 1 dirty → +3/tick
    useNetworkStore.getState().tickTraceEscalation();
    expect(useNetworkStore.getState().trace.progress).toBe(3);
  });

  it('scrubbing the whole route in time shakes the trace off (gateway safe)', () => {
    seedEscalation(['gateway', 'isp-a', 'corp-b']);
    useNetworkStore.getState().backHackHop(); // corp-b
    expect(useNetworkStore.getState().trace.active).toBe(true);
    useNetworkStore.getState().backHackHop(); // isp-a → route clean
    const { trace } = useNetworkStore.getState();
    expect(trace.active).toBe(false);
    expect(trace.gatewaySeized).toBe(false);
  });

  it('a fully-scrubbed route stops escalating even if a tick fires', () => {
    seedEscalation(['gateway', 'isp-a'], ['isp-a']); // nothing dirty
    const before = useNetworkStore.getState().trace.progress;
    useNetworkStore.getState().tickTraceEscalation();
    const after = useNetworkStore.getState();
    expect(after.trace.active).toBe(false);
    expect(after.trace.progress).toBe(before); // no further climb
  });

  it('back-hack is a no-op when no escalation is active', () => {
    useNetworkStore.setState({
      session: null,
      trace: {
        active: false,
        progress: 0,
        currentNodeIndex: 0,
        gatewaySeized: false,
      },
    });
    useNetworkStore.getState().backHackHop();
    expect(useNetworkStore.getState().trace.active).toBe(false);
  });
});
