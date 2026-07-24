import { beforeEach, describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import { getPopulation } from '../engine/IdentityEngine';
import type { Mission } from '../types/game';

/**
 * applyRecordEdit lands the contracted edit on the identity graph and completes
 * the contract (the in-hack confirm button calls this).
 */
const editMission = (over: Partial<Mission['recordEdit']> & { id: string }): Mission => ({
  id: over.id,
  title: 'edit',
  employer: 'Anonymous Broker',
  description: 'd',
  targetServerId: 'db-criminal',
  type: 'clear_record',
  reward: 4000,
  reputationGain: 8,
  securityLevel: 4,
  deadline: null,
  completed: false,
  failed: false,
  accepted: true,
  faction: 'independent',
  recordEdit: {
    identityId: over.identityId!,
    subjectName: over.subjectName ?? 'Subject',
    registryServerId: 'db-criminal',
    field: over.field ?? 'criminal.cleared',
    value: over.value ?? 1,
  },
});

describe('gameStore — applyRecordEdit', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('clears a subject\'s convictions and completes the contract', () => {
    const convicted = getPopulation().query('convictions ! None')[0]!;
    expect(getPopulation().criminal(convicted.id)!.convictions.length).toBeGreaterThan(0);
    const m = editMission({ id: 'm-re', identityId: convicted.id });
    useGameStore.setState((s) => ({ missions: [...s.missions, m] }));

    expect(useGameStore.getState().applyRecordEdit('m-re')).toBe(true);
    expect(getPopulation().criminal(convicted.id)!.convictions).toEqual([]);
    expect(useGameStore.getState().missions.find((x) => x.id === 'm-re')!.completed).toBe(true);
  });

  it('marks a living subject deceased', () => {
    const living = getPopulation().query('status ! deceased')[0]!;
    const m = editMission({
      id: 'm-d',
      identityId: living.id,
      field: 'civil.deceased',
      value: 1,
    });
    useGameStore.setState((s) => ({ missions: [...s.missions, m] }));
    useGameStore.getState().applyRecordEdit('m-d');
    expect(getPopulation().civil(living.id)!.deceased).toBe(true);
  });

  it('returns false for a non-record-edit contract', () => {
    expect(useGameStore.getState().applyRecordEdit('nope')).toBe(false);
  });
});
