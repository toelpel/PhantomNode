import { beforeEach, describe, it, expect } from 'vitest';
import { useLegalStore } from './legalStore';
import { useGameStore } from './gameStore';
import { useNetworkStore } from './networkStore';
import { usePlayerStore } from './playerStore';

/**
 * The legal ladder: a traced catch opens a case that escalates warned → fined →
 * raid → seizure on timers, and is escapable (pay the fine, or go dark before
 * the raid) until the very end.
 */
describe('legalStore — the legal ladder', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset(); // also resets legal + trace + player
  });

  it('opens a case in the warned stage', () => {
    useLegalStore.getState().openCase(0.6, 100);
    expect(useLegalStore.getState().stage).toBe('warned');
    expect(useLegalStore.getState().fineAmount).toBeGreaterThan(0);
  });

  it('is one case at a time — a second open is ignored', () => {
    useLegalStore.getState().openCase(0.6, 100);
    const t = useLegalStore.getState().transitionTick;
    useLegalStore.getState().openCase(1, 100);
    expect(useLegalStore.getState().transitionTick).toBe(t);
  });

  it('escalates warned → fined → raid → seizure on its timers', () => {
    useLegalStore.getState().openCase(0.5, 0);
    // warned → fined
    useLegalStore.getState().tickLegal(useLegalStore.getState().transitionTick);
    expect(useLegalStore.getState().stage).toBe('fined');
    // fined → raid (deadline missed)
    useLegalStore.getState().tickLegal(useLegalStore.getState().transitionTick);
    expect(useLegalStore.getState().stage).toBe('raid');
    // raid → seizure (game over via the existing gatewaySeized flag)
    useLegalStore.getState().tickLegal(useLegalStore.getState().raidAtTick!);
    expect(useNetworkStore.getState().trace.gatewaySeized).toBe(true);
    expect(useLegalStore.getState().stage).toBe('clear');
  });

  it('paying the fine clears the case', () => {
    useGameStore.setState({ credits: 100000 });
    useLegalStore.getState().openCase(0.5, 0);
    useLegalStore.getState().tickLegal(useLegalStore.getState().transitionTick); // → fined
    const before = useGameStore.getState().credits;
    const fine = useLegalStore.getState().fineAmount;
    expect(useLegalStore.getState().payFine()).toBe(true);
    expect(useLegalStore.getState().stage).toBe('clear');
    expect(useGameStore.getState().credits).toBe(before - fine);
  });

  it('cannot pay a fine you cannot afford', () => {
    useGameStore.setState({ credits: 0 });
    useLegalStore.getState().openCase(1, 0);
    useLegalStore.getState().tickLegal(useLegalStore.getState().transitionTick); // → fined
    expect(useLegalStore.getState().payFine()).toBe(false);
    expect(useLegalStore.getState().stage).toBe('fined');
  });

  it('going dark during the raid clears the case for a near-miss (no seizure)', () => {
    useLegalStore.getState().openCase(0.5, 0);
    useLegalStore.getState().tickLegal(useLegalStore.getState().transitionTick); // → fined
    useLegalStore.getState().tickLegal(useLegalStore.getState().transitionTick); // → raid
    const ethicsBefore = usePlayerStore.getState().ethics;
    expect(useLegalStore.getState().goDark()).toBe(true);
    expect(useLegalStore.getState().stage).toBe('clear');
    expect(useNetworkStore.getState().trace.gatewaySeized).toBe(false);
    // Underground cred up (near-miss reward).
    expect(usePlayerStore.getState().ethics).toBeGreaterThan(ethicsBefore);
  });

  it('go dark / pay are only valid in their own stage', () => {
    useLegalStore.getState().openCase(0.5, 0); // warned
    expect(useLegalStore.getState().payFine()).toBe(false);
    expect(useLegalStore.getState().goDark()).toBe(false);
  });
});
