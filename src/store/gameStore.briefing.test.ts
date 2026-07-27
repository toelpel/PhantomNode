import { beforeEach, describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import { BRIEFING_QUESTIONS, STRAIGHT_AT } from '../engine/BriefingEngine';
import type { Mission } from '../types/game';

const m = (over: Partial<Mission> = {}): Mission => ({
  id: 'm1',
  title: 'A job',
  employer: 'ACME',
  description: 'd',
  targetServerId: 'corp-b',
  type: 'steal_file',
  reward: 3000,
  reputationGain: 2,
  securityLevel: 3,
  deadline: null,
  completed: false,
  failed: false,
  accepted: false,
  faction: 'neutral',
  ...over,
});

const mission = () => useGameStore.getState().missions.find((x) => x.id === 'm1')!;

describe('gameStore.askBriefing', () => {
  beforeEach(() => {
    usePlayerStore.getState().resetAll();
    useGameStore.setState({ missions: [m()] });
  });

  it('answers, and records that the question was put', () => {
    const a = useGameStore.getState().askBriefing('m1', 'how_secure');
    expect(a?.text.length).toBeGreaterThan(0);
    expect(mission().asked).toEqual(['how_secure']);
  });

  it('records each question once, however often it is asked', () => {
    for (let i = 0; i < 4; i += 1) useGameStore.getState().askBriefing('m1', 'why_money');
    expect(mission().asked).toEqual(['why_money']);
  });

  it('accumulates the three separately', () => {
    for (const q of BRIEFING_QUESTIONS) useGameStore.getState().askBriefing('m1', q);
    expect(mission().asked).toHaveLength(BRIEFING_QUESTIONS.length);
  });

  it('costs nothing — no credits, no heat, no reputation', () => {
    const before = {
      credits: useGameStore.getState().credits,
      heat: usePlayerStore.getState().heat,
      rating: usePlayerStore.getState().rating,
    };
    for (const q of BRIEFING_QUESTIONS) useGameStore.getState().askBriefing('m1', q);
    expect(useGameStore.getState().credits).toBe(before.credits);
    expect(usePlayerStore.getState().heat).toBe(before.heat);
    expect(usePlayerStore.getState().rating).toBe(before.rating);
  });

  it('does not accept or otherwise touch the contract', () => {
    useGameStore.getState().askBriefing('m1', 'who_target');
    expect(mission().accepted).toBe(false);
    expect(useGameStore.getState().activeMission).toBeNull();
  });

  it('gives the same answer after a reload of the same state', () => {
    const first = useGameStore.getState().askBriefing('m1', 'why_money');
    const again = useGameStore.getState().askBriefing('m1', 'why_money');
    expect(again).toEqual(first);
  });

  it('answers more straightly as reputation climbs', () => {
    usePlayerStore.setState({ rating: 0 });
    expect(useGameStore.getState().askBriefing('m1', 'how_secure')?.fidelity).toBe(
      'refused',
    );
    usePlayerStore.setState({ rating: STRAIGHT_AT });
    expect(useGameStore.getState().askBriefing('m1', 'how_secure')?.fidelity).toBe(
      'straight',
    );
  });

  it('returns null for a contract that is not there', () => {
    expect(useGameStore.getState().askBriefing('nope', 'why_money')).toBeNull();
  });

  it('never writes an Intel record — being told a name is not reading one', () => {
    usePlayerStore.setState({ rating: 40 });
    useGameStore.getState().askBriefing('m1', 'who_target');
    expect(usePlayerStore.getState().capturedIntel).toHaveLength(0);
    expect(usePlayerStore.getState().capturedFacts).toHaveLength(0);
  });
});
