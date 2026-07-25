import { describe, it, expect } from 'vitest';
import { SecurityResponse } from './SecurityResponse';
import type { WorldServer } from '../types/network';

function server(over: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 's', name: 'S', ip: '1.1.1.1', type: 'corporate', sector: 'logistics',
    securityLevel: 2, proxies: 1, passwordStrength: 2, logs: [], x: 0, y: 0,
    owner: 'Acme', connections: [], hacked: false, owned: false, ...over,
  };
}

describe('SecurityResponse.defenceFor — the loudest defence answers', () => {
  it('a firewall speaks when the host has proxies', () => {
    expect(SecurityResponse.defenceFor(server({ proxies: 2, passwordStrength: 0 }))).toBe('FIREWALL');
  });

  it('access control speaks when there are no proxies but there is auth', () => {
    expect(SecurityResponse.defenceFor(server({ proxies: 0, passwordStrength: 3 }))).toBe(
      'ACCESS CONTROL',
    );
  });

  it('a bare host falls back to intrusion detection', () => {
    expect(SecurityResponse.defenceFor(server({ proxies: 0, passwordStrength: 0 }))).toBe(
      'INTRUSION DETECTION',
    );
  });

  it('a sentinel host (sec ≥ 4, right archetype) speaks over the rest', () => {
    // government is a sentinel archetype; sec 5 carries one.
    const gov = server({ type: 'government', securityLevel: 5, proxies: 3, passwordStrength: 4 });
    expect(SecurityResponse.defenceFor(gov)).toBe('SENTINEL');
  });
});

describe('SecurityResponse.forRefusal — the host talks back', () => {
  it('names the defence and why, per refusal kind', () => {
    const s = server({ proxies: 2 });
    expect(SecurityResponse.forRefusal(s, 'wrong-action').defence).toBe('FIREWALL');
    expect(SecurityResponse.forRefusal(s, 'wrong-action').message).toMatch(/^⚠ FIREWALL:/);
    expect(SecurityResponse.forRefusal(s, 'wrong-record').message).toMatch(/warrant/i);
    expect(SecurityResponse.forRefusal(s, 'blocked').message).toMatch(/access denied/i);
  });

  it('the message always leads with the defence name', () => {
    for (const kind of ['wrong-action', 'wrong-record', 'blocked'] as const) {
      const r = SecurityResponse.forRefusal(server(), kind);
      expect(r.message.includes(r.defence)).toBe(true);
    }
  });
});
