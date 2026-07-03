import { beforeEach, describe, it, expect } from 'vitest';
import { usePlayerStore } from './playerStore';

/**
 * C3 dawdle tax: phished credentials rotate — a credential granted with a
 * rotatesAtTick goes cold once the clock passes it, which prunes it, flips
 * isMaintainerPhished false (so RECON confidence decays), and lets the caller
 * harden the host. Credentials with no rotation clock never expire.
 */
describe('playerStore credential rotation (C3)', () => {
  beforeEach(() => {
    usePlayerStore.setState({ credentials: [] });
  });

  it('prunes only aged credentials and returns their server ids', () => {
    usePlayerStore.setState({
      credentials: [
        { serverId: 'warm', quality: 1, rotatesAtTick: 100 },
        { serverId: 'cold', quality: 1, rotatesAtTick: 50 },
        { serverId: 'forever', quality: 1 }, // no clock → never rotates
      ],
    });
    const rotated = usePlayerStore.getState().pruneStaleCredentials(60);
    expect(rotated).toEqual(['cold']);
    const left = usePlayerStore.getState().credentials.map((c) => c.serverId).sort();
    expect(left).toEqual(['forever', 'warm']);
  });

  it('is a no-op (empty result) when nothing has aged out', () => {
    usePlayerStore.setState({
      credentials: [{ serverId: 'warm', quality: 1, rotatesAtTick: 100 }],
    });
    expect(usePlayerStore.getState().pruneStaleCredentials(10)).toEqual([]);
    expect(usePlayerStore.getState().credentials).toHaveLength(1);
  });

  it('isMaintainerPhished is true while warm and false once rotated', () => {
    usePlayerStore.setState({
      credentials: [{ serverId: 'srv', quality: 1, rotatesAtTick: 100 }],
    });
    expect(usePlayerStore.getState().isMaintainerPhished('srv', 50)).toBe(true);
    // Past the rotation tick the credential no longer counts as phished intel.
    expect(usePlayerStore.getState().isMaintainerPhished('srv', 150)).toBe(false);
  });
});
