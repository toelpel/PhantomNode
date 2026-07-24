import { beforeEach, describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import { usePlotStore } from './plotStore';
import type { Mission } from '../types/game';

/**
 * Accepting a faction contract drives the story's loyalty fork (the engine-level
 * commit/defect logic is tested in plotStore.test).
 */
const factionMission = (id: string, faction: 'helix' | 'vance'): Mission => ({
  id,
  title: 't',
  employer: faction === 'helix' ? 'HELIX Industries' : 'VANCE Corporation',
  description: 'd',
  targetServerId: 'corp-helix',
  type: 'steal_file',
  reward: 1000,
  reputationGain: 4,
  securityLevel: 2,
  deadline: null,
  completed: false,
  failed: false,
  accepted: false,
  faction,
});

describe('gameStore — accepting a faction contract commits loyalty', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('committing on a HELIX contract sets loyalty', () => {
    useGameStore.setState((s) => ({ missions: [...s.missions, factionMission('m-h', 'helix')] }));
    useGameStore.getState().acceptMission('m-h');
    expect(usePlotStore.getState().loyalty).toBe(-1);
  });

  it('taking the opposing side afterwards defects', () => {
    useGameStore.setState((s) => ({
      missions: [
        ...s.missions,
        factionMission('m-h', 'helix'),
        factionMission('m-v', 'vance'),
      ],
    }));
    useGameStore.getState().acceptMission('m-h');
    useGameStore.getState().acceptMission('m-v');
    expect(usePlotStore.getState().loyalty).toBe(1);
    expect(usePlotStore.getState().flags.defected).toBe(true);
  });
});
