import { describe, it, expect, beforeEach } from 'vitest';
import { usePlayerStore } from './playerStore';

/** S5: the sentinel blind spot reads through the existing phishing state. */
describe('playerStore.isMaintainerPhished', () => {
  beforeEach(() => {
    usePlayerStore.getState().resetAll();
  });

  it('is false for a target with no phishing history', () => {
    expect(usePlayerStore.getState().isMaintainerPhished('corp-x', 0)).toBe(false);
  });

  it('is true once a credential is held for the target', () => {
    usePlayerStore.getState().addCredential({ serverId: 'corp-x', quality: 0.5 });
    expect(usePlayerStore.getState().isMaintainerPhished('corp-x', 0)).toBe(true);
    // ...but only for that target.
    expect(usePlayerStore.getState().isMaintainerPhished('corp-y', 0)).toBe(false);
  });

  it('is true while an active pretext flag stands, and lapses when it decays', () => {
    usePlayerStore.getState().flagPretext('corp-z', 'it_support', 100);
    expect(usePlayerStore.getState().isMaintainerPhished('corp-z', 50)).toBe(true);
    expect(usePlayerStore.getState().isMaintainerPhished('corp-z', 100)).toBe(false);
  });
});

/** S4: a SIM-swap sets the same maintainer signal as a phish, no new seam. */
describe('playerStore.simSwapMaintainer (Telecom auth bypass)', () => {
  beforeEach(() => usePlayerStore.getState().resetAll());

  it('grants a working credential that pre-solves auth for that server', () => {
    usePlayerStore.getState().simSwapMaintainer('corp-a', 100);
    const cred = usePlayerStore.getState().credentialFor('corp-a');
    expect(cred).toBeDefined();
    expect(cred!.quality).toBeGreaterThan(0);
  });

  it('lights the maintainer blind spot for the swapped server only', () => {
    usePlayerStore.getState().simSwapMaintainer('corp-a', 100);
    expect(usePlayerStore.getState().isMaintainerPhished('corp-a', 100)).toBe(true);
    expect(usePlayerStore.getState().isMaintainerPhished('corp-b', 100)).toBe(false);
  });

  it('rotates on the usual credential clock (goes cold)', () => {
    usePlayerStore.getState().simSwapMaintainer('corp-a', 100);
    const rot = usePlayerStore.getState().credentialFor('corp-a')!.rotatesAtTick!;
    expect(usePlayerStore.getState().isMaintainerPhished('corp-a', rot - 1)).toBe(true);
    expect(usePlayerStore.getState().isMaintainerPhished('corp-a', rot + 1)).toBe(false);
  });
});
