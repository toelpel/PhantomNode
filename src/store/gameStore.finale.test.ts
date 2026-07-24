import { beforeEach, describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import { usePlotStore } from './plotStore';

/**
 * Completing the S1 finale resolves the season into a diegetic ending whose
 * flavour reflects the number-race outcome.
 */
describe('gameStore — the S1 finale resolution', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  const endingMail = () =>
    useGameStore.getState().mail.find((m) => m.subject.includes('season closed'));

  it('posts a "control" ending when the backdoor-control side led', () => {
    usePlotStore.setState({ loyalty: 1, raceVars: { backdoorControl: 20, purgeProgress: 3 } });
    useGameStore.getState().resolveSeasonFinale();
    expect(endingMail()).toBeDefined();
    expect(endingMail()!.body).toContain('yours now');
  });

  it('posts a "purge" ending when the purge side led', () => {
    usePlotStore.setState({ loyalty: -1, raceVars: { backdoorControl: 2, purgeProgress: 30 } });
    useGameStore.getState().resolveSeasonFinale();
    expect(endingMail()!.body).toContain('burned out');
  });

  it('completing m-S1-finale triggers the ending', () => {
    // Seed a committed run with a lead and drop the finale onto the board.
    usePlotStore.setState({ loyalty: 1, raceVars: { backdoorControl: 5, purgeProgress: 0 } });
    const finale = useGameStore.getState().missions.find((m) => m.id === 'm-S1-finale');
    expect(finale).toBeDefined();
    useGameStore.getState().completeMission('m-S1-finale', 999);
    expect(endingMail()).toBeDefined();
  });
});
