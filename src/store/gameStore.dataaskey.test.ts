import { beforeEach, describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import type { Mission, MailItem } from '../types/game';
import type { StolenAsset } from '../types/loot';

/**
 * D3: a data-as-key contract is fulfilled only by delivering the exact stolen
 * file it names (requiredKey). The right key completes it; a wrong file off the
 * right host is rejected. See gameStore.sendReply.
 */
const KEY_SERVER = 'corp-vantage';
const KEY_FILE = 'access_token_9f.db';

const keyMission = (): Mission =>
  ({
    id: 'm-key',
    title: 'Recover the access token',
    employer: 'Anonymous Tip',
    description: '',
    targetServerId: KEY_SERVER,
    type: 'steal_file',
    reward: 2000,
    reputationGain: 5,
    securityLevel: 3,
    deadline: null,
    completed: false,
    failed: false,
    accepted: true,
    faction: 'independent',
    requiredKey: { serverId: KEY_SERVER, fileName: KEY_FILE },
  }) as Mission;

const requestMail = (): MailItem =>
  ({
    id: 'req-key',
    from: 'Anonymous Tip',
    subject: '[AWAITING PAYLOAD] Recover the access token',
    body: '',
    read: false,
    timestamp: 0,
    faction: 'independent',
    expectsDelivery: true,
    missionId: 'm-key',
  }) as MailItem;

const asset = (over: Partial<StolenAsset> = {}): StolenAsset => ({
  id: 'good',
  kind: 'file',
  filename: KEY_FILE,
  sourceServerId: KEY_SERVER,
  sourceServerName: 'Vantage',
  acquiredTick: 0,
  contents: '',
  saleValue: 500,
  sold: false,
  fromMissionType: 'steal_file',
  sourceFileName: KEY_FILE,
  ...over,
});

describe('gameStore.sendReply — data-as-key (D3)', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
    useGameStore.setState((s) => ({
      missions: [...s.missions, keyMission()],
      mail: [requestMail(), ...s.mail],
    }));
  });

  it('completes when the exact required key file is delivered', () => {
    usePlayerStore.setState({ vault: [asset()] });
    const r = useGameStore.getState().sendReply('req-key', 'good');
    expect(r.ok).toBe(true);
    expect(useGameStore.getState().missions.find((m) => m.id === 'm-key')!.completed).toBe(
      true,
    );
  });

  it('rejects the wrong file even off the right host', () => {
    usePlayerStore.setState({
      vault: [asset({ id: 'wrong', sourceFileName: 'not_the_key.db', filename: 'not_the_key.db' })],
    });
    const r = useGameStore.getState().sendReply('req-key', 'wrong');
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('wrong_payload');
    expect(useGameStore.getState().missions.find((m) => m.id === 'm-key')!.completed).toBe(
      false,
    );
  });
});
