import { describe, it, expect } from 'vitest';
import { MissionEngine } from './MissionEngine';
import { IdentityEngine } from './IdentityEngine';
import type { WorldServer } from '../types/network';

/**
 * trace_transfer is generated from the identity graph's back-dated transaction
 * history — a real, walkable money trail. It must always name a payer with an
 * outbound transfer whose receiver's record is reachable in-world.
 */

const bank = (id: string): WorldServer => ({
  id,
  name: id,
  ip: '10.0.0.1',
  type: 'bank',
  sector: 'finance',
  securityLevel: 3,
  proxies: 1,
  passwordStrength: 1,
  x: 0,
  y: 0,
  owner: 'o',
  connections: [],
  hacked: false,
  owned: false,
  logs: [],
});

describe('MissionEngine.generateTraceTransfer', () => {
  const pop = IdentityEngine.generate(2024, {
    size: 120,
    bankServerIds: ['bank-a', 'bank-b'],
  });
  const world = [bank('bank-a'), bank('bank-b')];

  it('names a payer with a real outbound transfer and a reachable receiver', () => {
    const m = MissionEngine.generateTraceTransfer({
      rating: 30,
      world,
      excludeIds: new Set(),
      tick: 100,
      pop,
    });
    expect(m).not.toBeNull();
    expect(m!.type).toBe('trace_transfer');
    const receiverId = m!.traceTarget!.receiverId;
    // Receiver is a real identity whose record is reachable (bank in-world).
    expect(pop.byId.has(receiverId)).toBe(true);
    const receiverBank = pop.financial(receiverId)!.bankServerId;
    expect(world.map((s) => s.id)).toContain(receiverBank);
    // The contract's target is the payer's bank, a real host.
    expect(world.map((s) => s.id)).toContain(m!.targetServerId);
  });

  it('returns null when no receiver record is reachable in the given world', () => {
    // A world with a bank that holds no account-holders' *counterparties* — use
    // an empty world so no bank is reachable at all.
    const m = MissionEngine.generateTraceTransfer({
      rating: 30,
      world: [],
      excludeIds: new Set(),
      tick: 100,
      pop,
    });
    expect(m).toBeNull();
  });

  it('is deliverable-shaped (has a maxpayment ceiling, no deadline)', () => {
    const m = MissionEngine.generateTraceTransfer({
      rating: 30,
      world,
      excludeIds: new Set(),
      tick: 100,
      pop,
    })!;
    expect(m.maxpayment).toBeGreaterThan(m.reward);
    expect(m.deadline).toBeNull();
  });
});
