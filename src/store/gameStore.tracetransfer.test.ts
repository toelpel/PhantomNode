import { beforeEach, describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import type { Mission } from '../types/game';
import type { StolenAsset } from '../types/loot';

/**
 * trace_transfer delivery: the contract is fulfilled by delivering a record that
 * belongs to the traced receiver — from whatever host it was pulled off — and
 * rejected otherwise. (Generation solvability is covered by the engine test.)
 */

const RCV = 'id-receiver';

const traceMission = (): Mission => ({
  id: 'm-tt-1',
  title: 'Trace the transfer',
  employer: 'Anonymous Broker',
  description: 'follow the money',
  targetServerId: 'bank-helios',
  type: 'trace_transfer',
  reward: 5000,
  reputationGain: 8,
  securityLevel: 3,
  deadline: null,
  completed: false,
  failed: false,
  accepted: true,
  faction: 'independent',
  traceTarget: { receiverId: RCV, receiverName: 'Rae Receiver', payerName: 'Paul Payer' },
});

const record = (identityId: string): StolenAsset => ({
  id: `asset-${identityId}`,
  kind: 'file',
  filename: 'rae_receiver_ab12.rec',
  sourceServerId: 'bank-archipelago', // a DIFFERENT host than the mission target
  sourceServerName: 'Archipelago',
  acquiredTick: 10,
  contents: 'ACCOUNT RECORD',
  saleValue: 0,
  sold: false,
  fromMissionType: null,
  forMissionId: null,
  identityId,
});

const reqMailId = (missionId: string) =>
  useGameStore.getState().mail.find((m) => m.missionId === missionId && m.expectsDelivery)!.id;

describe('gameStore — trace_transfer delivery', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
    useGameStore.setState((s) => ({ missions: [...s.missions, traceMission()] }));
  });

  it('completes when the traced receiver record is delivered (from any host)', () => {
    useGameStore.getState().requestDelivery('m-tt-1');
    usePlayerStore.getState().addAsset(record(RCV));
    useGameStore.getState().sendReply(reqMailId('m-tt-1'), `asset-${RCV}`);
    expect(useGameStore.getState().missions.find((m) => m.id === 'm-tt-1')!.completed).toBe(true);
  });

  it('rejects a record belonging to the wrong person', () => {
    useGameStore.getState().requestDelivery('m-tt-1');
    usePlayerStore.getState().addAsset(record('id-someone-else'));
    useGameStore.getState().sendReply(reqMailId('m-tt-1'), 'asset-id-someone-else');
    expect(useGameStore.getState().missions.find((m) => m.id === 'm-tt-1')!.completed).toBe(false);
  });
});
