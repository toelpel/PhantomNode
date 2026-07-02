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
