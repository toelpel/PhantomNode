import { beforeEach, describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';

/**
 * The scoop reducer: a rival that reaches a contract first voids it — the
 * mission fails, drops out of accepted, and the player gets a [CONTRACT VOID]
 * mail. Only an open, accepted contract can be scooped. See gameStore.scoopMission.
 */
describe('gameStore.scoopMission (C1)', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('voids an accepted contract with a mail', () => {
    const m = useGameStore.getState().missions.find((x) => x.type === 'steal_file')!;
    useGameStore.getState().acceptMission(m.id);
    useGameStore.getState().scoopMission(m.id);

    const after = useGameStore.getState().missions.find((x) => x.id === m.id)!;
    expect(after.failed).toBe(true);
    expect(after.accepted).toBe(false);
    expect(
      useGameStore.getState().mail.some((ml) => ml.subject.includes('[CONTRACT VOID]')),
    ).toBe(true);
  });

  it('does not scoop a contract the player never accepted', () => {
    const m = useGameStore.getState().missions.find((x) => !x.accepted && !x.completed)!;
    useGameStore.getState().scoopMission(m.id);
    expect(useGameStore.getState().missions.find((x) => x.id === m.id)!.failed).toBe(false);
  });

  it('does not re-void an already-completed contract', () => {
    const m = useGameStore.getState().missions.find((x) => x.type === 'steal_file')!;
    useGameStore.getState().acceptMission(m.id);
    useGameStore.getState().completeMission(m.id, 40);
    useGameStore.getState().scoopMission(m.id);
    expect(useGameStore.getState().missions.find((x) => x.id === m.id)!.failed).toBe(false);
  });
});
