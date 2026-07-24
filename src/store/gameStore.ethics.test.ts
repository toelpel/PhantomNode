import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import { EthicsEngine } from '../engine/EthicsEngine';

/**
 * The hidden ethics axis moves per completed verb. It never gates anything —
 * these tests just confirm completing a job shifts it by the verb's delta and
 * that a new identity starts centred.
 */
describe('gameStore — ethics axis on completion', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('a new identity starts ethically centred', () => {
    expect(usePlayerStore.getState().ethics).toBe(0);
  });

  it('completing a verb shifts ethics by that verb delta', () => {
    const mission = useGameStore.getState().missions.find((m) => m.type === 'steal_file')!;
    const before = usePlayerStore.getState().ethics;
    useGameStore.getState().completeMission(mission.id, 999);
    expect(usePlayerStore.getState().ethics).toBe(before + EthicsEngine.deltaFor('steal_file'));
  });

  it('destructive-toward-corp verbs move ethics positive', () => {
    const mission = useGameStore.getState().missions.find((m) => m.type === 'sabotage');
    if (!mission) return; // no sabotage contract on the boot board — skip
    const before = usePlayerStore.getState().ethics;
    useGameStore.getState().completeMission(mission.id, 999);
    expect(usePlayerStore.getState().ethics).toBeGreaterThan(before);
  });
});
