import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';
import { useNetworkStore } from './networkStore';
import type { Lead } from '../types/lead';

/**
 * The Investigation Board reducer: addLead pins a lead, followLead reveals its
 * target on the NetMap and drops a linked contract onto the board, marking the
 * lead followed. See LeadEngine + gameStore.followLead.
 */
describe('gameStore leads (Investigation Board)', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  // A hidden server to reveal — corp-meridian is not in the initial discovered set.
  const HIDDEN = 'corp-meridian';
  const fakeLead = (over: Partial<Lead> = {}): Lead => ({
    id: 'lead-t-1',
    threadId: 't',
    step: 1,
    subject: 'Dossier: J. Vance',
    fromServerId: 'corp-vance',
    fromMissionId: 'm-x',
    revealServerId: HIDDEN,
    hint: 'Dossier: J. Vance turns up in Meridian records — follow the trail.',
    followed: false,
    ...over,
  });

  it('starts seeded with the authored Phantom Node thread opener', () => {
    const leads = useGameStore.getState().leads;
    expect(leads.some((l) => l.threadId === 'phantom-node' && l.step === 1)).toBe(true);
  });

  it('addLead pins a lead and dedupes by id', () => {
    const before = useGameStore.getState().leads.length;
    useGameStore.getState().addLead(fakeLead());
    useGameStore.getState().addLead(fakeLead());
    expect(useGameStore.getState().leads).toHaveLength(before + 1);
  });

  it('followLead reveals the target, spawns a contract, and marks it followed', () => {
    // Precondition: the target is hidden.
    expect(useNetworkStore.getState().discoveredServerIds).not.toContain(HIDDEN);

    useGameStore.getState().addLead(fakeLead());
    useGameStore.getState().followLead('lead-t-1');

    // Target revealed on the NetMap.
    expect(useNetworkStore.getState().discoveredServerIds).toContain(HIDDEN);
    // Lead marked followed.
    expect(useGameStore.getState().leads.find((l) => l.id === 'lead-t-1')!.followed).toBe(
      true,
    );
    // A linked contract now targets the revealed server.
    const spawned = useGameStore
      .getState()
      .missions.find((m) => m.targetServerId === HIDDEN && m.id.startsWith('ml-'));
    expect(spawned).toBeTruthy();
    expect(spawned!.type).toBe('steal_file');
  });

  it('followLead is idempotent — a second follow spawns no duplicate contract', () => {
    useGameStore.getState().addLead(fakeLead());
    useGameStore.getState().followLead('lead-t-1');
    useGameStore.getState().followLead('lead-t-1');
    const spawned = useGameStore
      .getState()
      .missions.filter((m) => m.id.startsWith('ml-lead-t-1'));
    expect(spawned).toHaveLength(1);
  });
});
