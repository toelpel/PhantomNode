import { beforeEach, describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import { useUIStore } from './uiStore';

/**
 * The scoop reducer: a rival that reaches a contract first voids it — the
 * mission fails, drops out of accepted, and the player gets a CONTRACT SCOOPED
 * notice. (The old [CONTRACT VOID] inbox mail was retired — losing a race is
 * not correspondence; see feat/notification-routing.) Only an open, accepted
 * contract can be scooped. See gameStore.scoopMission.
 */
describe('gameStore.scoopMission (C1)', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
    useUIStore.setState({ notifications: [], toasts: [] });
  });

  it('voids an accepted contract and raises a scoop notice', () => {
    const m = useGameStore.getState().missions.find((x) => x.type === 'steal_file')!;
    useGameStore.getState().acceptMission(m.id);
    useGameStore.getState().scoopMission(m.id);

    const after = useGameStore.getState().missions.find((x) => x.id === m.id)!;
    expect(after.failed).toBe(true);
    expect(after.accepted).toBe(false);
    // The void surfaces as a toast (mirrored into notices.exe), not inbox mail.
    expect(
      useUIStore.getState().notifications.some((n) => n.title === 'CONTRACT SCOOPED'),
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
