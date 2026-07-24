import { beforeEach, describe, it, expect } from 'vitest';
import { useNetworkStore } from './networkStore';
import type { HackSession } from '../types/network';

/**
 * The stealth window: a cold entry (foothold re-entry / phish-presolve) doesn't
 * start the trace until the first tamper. These pin the arming state machine —
 * the store surface, not the connect flow.
 */

function seedSession(over: Partial<HackSession>) {
  const session = {
    id: 'sess-test',
    connected: true,
    phase: 'access',
    traceProgress: 0,
    traceSpeed: 5,
    startedAtTick: 0,
    bounceRoute: ['gateway', 'isp-a', 'corp-b'],
    logsCleaned: [],
    traceArmed: false,
    ...over,
  } as unknown as HackSession;
  useNetworkStore.setState({ session, currentTick: 10 });
}

describe('networkStore stealth window', () => {
  beforeEach(() => {
    useNetworkStore.setState({ session: null });
  });

  it('a cold session does not climb before it is armed', () => {
    seedSession({ traceArmed: false, phase: 'proxies' });
    useNetworkStore.getState().tickTrace(1);
    expect(useNetworkStore.getState().session!.traceProgress).toBe(0);
  });

  it('arming trips the one-shot detection and lets the trace climb', () => {
    seedSession({ traceArmed: false, phase: 'proxies' });
    useNetworkStore.getState().armTrace();
    const s = useNetworkStore.getState().session!;
    expect(s.traceArmed).toBe(true);
    expect(s.detected).toBe(true);
    useNetworkStore.getState().tickTrace(1);
    expect(useNetworkStore.getState().session!.traceProgress).toBeGreaterThan(0);
  });

  it('a loud (already-armed) session climbs immediately and never flags detection', () => {
    seedSession({ traceArmed: true, phase: 'proxies' });
    useNetworkStore.getState().tickTrace(1);
    expect(useNetworkStore.getState().session!.traceProgress).toBeGreaterThan(0);
    // Armed from connect → no discrete "spotted" moment.
    expect(useNetworkStore.getState().session!.detected).toBeFalsy();
  });

  it('a download/deed spike (bumpTrace) arms a cold session', () => {
    seedSession({ traceArmed: false, phase: 'access' });
    useNetworkStore.getState().bumpTrace(4);
    expect(useNetworkStore.getState().session!.traceArmed).toBe(true);
    expect(useNetworkStore.getState().session!.detected).toBe(true);
  });

  it('entering a front-door phase arms a cold session; access does not', () => {
    seedSession({ traceArmed: false, phase: 'connecting' });
    useNetworkStore.getState().setPhase('access'); // reading is free
    expect(useNetworkStore.getState().session!.traceArmed).toBe(false);
    useNetworkStore.getState().setPhase('proxies'); // tampering the front door
    expect(useNetworkStore.getState().session!.traceArmed).toBe(true);
  });

  it('arm is idempotent — a second arm keeps it armed', () => {
    seedSession({ traceArmed: false, phase: 'access' });
    useNetworkStore.getState().armTrace();
    useNetworkStore.getState().armTrace();
    expect(useNetworkStore.getState().session!.traceArmed).toBe(true);
    expect(useNetworkStore.getState().session!.detected).toBe(true);
  });
});
