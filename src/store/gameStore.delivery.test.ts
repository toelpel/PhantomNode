import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';

/**
 * Regression: a deliverable contract (steal_file / trace_hacker / plant_evidence)
 * must expose its [AWAITING PAYLOAD] reply mail the moment the deed is done —
 * NOT only on a clean disconnect. Bailing via the ⏻ DISCONNECT button used to
 * skip the completion path entirely, stranding the asset in the vault with no
 * mail to reply to. See requestDelivery + AccessTerminal.deliverAsset.
 */
describe('requestDelivery (deliverable payload request)', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  const deliverableMission = () =>
    useGameStore.getState().missions.find((m) => m.type === 'steal_file')!;

  it('posts an [AWAITING PAYLOAD] mail that expects delivery', () => {
    const mission = deliverableMission();
    useGameStore.getState().requestDelivery(mission.id);

    const requests = useGameStore
      .getState()
      .mail.filter((m) => m.missionId === mission.id && m.expectsDelivery);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.subject).toContain('[AWAITING PAYLOAD]');
    expect(requests[0]!.delivered).toBeFalsy();
  });

  it('flags the mission as awaiting delivery', () => {
    const mission = deliverableMission();
    useGameStore.getState().requestDelivery(mission.id);
    const updated = useGameStore
      .getState()
      .missions.find((m) => m.id === mission.id)!;
    expect(updated.awaitingDelivery).toBe(true);
  });

  it('is idempotent — a second call posts no duplicate request', () => {
    const mission = deliverableMission();
    useGameStore.getState().requestDelivery(mission.id);
    useGameStore.getState().requestDelivery(mission.id);
    const requests = useGameStore
      .getState()
      .mail.filter((m) => m.missionId === mission.id && m.expectsDelivery);
    expect(requests).toHaveLength(1);
  });

  it('ignores non-deliverable mission types', () => {
    const mission = useGameStore
      .getState()
      .missions.find((m) => m.type === 'delete_record' || m.type === 'bank_transfer');
    if (!mission) return; // no immediate-verb contract in the seed set
    const before = useGameStore.getState().mail.length;
    useGameStore.getState().requestDelivery(mission.id);
    const after = useGameStore
      .getState()
      .mail.filter((m) => m.missionId === mission.id && m.expectsDelivery);
    expect(after).toHaveLength(0);
    expect(useGameStore.getState().mail.length).toBe(before);
  });
});
