import { beforeEach, describe, it, expect } from 'vitest';
import { usePlayerStore } from './playerStore';

/**
 * Identity Provider → FORGE FEDERATION TOKEN (#246). Breaching an IdP mints a
 * time-boxed credential for every federated tenant — the supply-chain pivot —
 * reusing the credential seam so it pre-solves auth only and prunes like any
 * other credential.
 */
describe('playerStore.forgeFederationToken', () => {
  beforeEach(() => usePlayerStore.getState().resetAll());

  const forge = (tenants: string[], tick = 100) =>
    usePlayerStore.getState().forgeFederationToken('idp-x', tenants, tick);

  it('pre-solves auth on every federated tenant and no other server', () => {
    forge(['tenant-a', 'tenant-b']);
    const p = usePlayerStore.getState();
    expect(p.credentialFor('tenant-a')?.quality).toBe(1);
    expect(p.credentialFor('tenant-b')?.quality).toBe(1);
    expect(p.credentialFor('tenant-c')).toBeUndefined();
  });

  it('marks the tenants with the IdP as the federation source', () => {
    forge(['tenant-a']);
    const cred = usePlayerStore.getState().credentialFor('tenant-a')!;
    expect(cred.federationSourceId).toBe('idp-x');
  });

  it('returns the tenant ids it opened, de-duplicated', () => {
    const opened = forge(['tenant-a', 'tenant-a', 'tenant-b']);
    expect(opened.sort()).toEqual(['tenant-a', 'tenant-b']);
  });

  it('expires on the token clock (goes cold)', () => {
    forge(['tenant-a'], 100);
    const rot = usePlayerStore.getState().credentialFor('tenant-a')!.rotatesAtTick!;
    // Fresh within the window…
    expect(usePlayerStore.getState().isMaintainerPhished('tenant-a', rot - 1)).toBe(true);
    // …cold after it rotates, and pruning drops it.
    const cold = usePlayerStore.getState().pruneStaleCredentials(rot + 1);
    expect(cold).toContain('tenant-a');
    expect(usePlayerStore.getState().credentialFor('tenant-a')).toBeUndefined();
  });

  it('is a no-op that opens nothing for an IdP with no federated tenants', () => {
    const opened = forge([]);
    expect(opened).toEqual([]);
    expect(usePlayerStore.getState().credentials).toHaveLength(0);
  });
});
