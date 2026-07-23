import { describe, it, expect, beforeEach } from 'vitest';
import { useCheatStore } from './cheatStore';
import { useGameStore } from './gameStore';
import { useUIStore } from './uiStore';
import { CHEATS } from '../data/cheats';
import type { CheatDef } from '../types/cheat';

const byClass = (cls: CheatDef['class']) => CHEATS.find((c) => c.class === cls)!;

const cosmetic = byClass('cosmetic');
const comfort = byClass('comfort');
const god = byClass('god');

describe('cheatStore — the mark', () => {
  beforeEach(() => {
    useCheatStore.getState().reset();
    useGameStore.setState({ credits: 0 });
    useUIStore.setState({ toasts: [] });
  });

  it('starts clean with nothing used', () => {
    expect(useCheatStore.getState().mark).toBe('clean');
    expect(useCheatStore.getState().usedCodeIds).toEqual([]);
  });

  it('a cosmetic hook records the code but leaves the save clean', () => {
    useCheatStore.getState().applyCheat(cosmetic);
    expect(useCheatStore.getState().mark).toBe('clean');
    expect(useCheatStore.getState().usedCodeIds).toContain(cosmetic.id);
  });

  it('a comfort hook marks the save assisted', () => {
    useCheatStore.getState().applyCheat(comfort);
    expect(useCheatStore.getState().mark).toBe('assisted');
  });

  it('a god hook marks the save compromised', () => {
    useCheatStore.getState().applyCheat(god);
    expect(useCheatStore.getState().mark).toBe('compromised');
  });

  it('never regresses — a comfort hook after a god hook leaves it compromised', () => {
    useCheatStore.getState().applyCheat(god);
    useCheatStore.getState().applyCheat(comfort);
    expect(useCheatStore.getState().mark).toBe('compromised');
  });

  it('deduplicates used codes across repeat uses', () => {
    useCheatStore.getState().applyCheat(comfort);
    useCheatStore.getState().applyCheat(comfort);
    useCheatStore.getState().applyCheat(comfort);
    const used = useCheatStore.getState().usedCodeIds.filter((id) => id === comfort.id);
    expect(used).toHaveLength(1);
  });
});

describe('cheatStore — effects', () => {
  beforeEach(() => {
    useCheatStore.getState().reset();
    useGameStore.setState({ credits: 0 });
    useUIStore.setState({ toasts: [] });
  });

  it('a credits hook deposits immediately', () => {
    const hook = CHEATS.find(
      (c): c is CheatDef & { effect: { kind: 'credits'; amount: number } } =>
        c.effect.kind === 'credits',
    )!;
    useCheatStore.getState().applyCheat(hook);
    expect(useGameStore.getState().credits).toBe(hook.effect.amount);
  });

  it('re-using a hook re-applies its effect — the collection is not a consumable', () => {
    const hook = CHEATS.find(
      (c): c is CheatDef & { effect: { kind: 'credits'; amount: number } } =>
        c.effect.kind === 'credits',
    )!;
    useCheatStore.getState().applyCheat(hook);
    useCheatStore.getState().applyCheat(hook);
    expect(useGameStore.getState().credits).toBe(hook.effect.amount * 2);
  });

  it('pushes a toast naming the hook', () => {
    useCheatStore.getState().applyCheat(cosmetic);
    const toast = useUIStore.getState().toasts.at(-1);
    expect(toast?.title.toLowerCase()).toContain(cosmetic.code.toLowerCase());
  });

  it('reports the board as not installed until it is', () => {
    expect(useCheatStore.getState().boardInstalled).toBe(false);
    useCheatStore.getState().installBoard();
    expect(useCheatStore.getState().boardInstalled).toBe(true);
  });

  it('reset returns a fresh identity to an unmarked, empty state', () => {
    useCheatStore.getState().applyCheat(god);
    useCheatStore.getState().installBoard();
    useCheatStore.getState().reset();
    expect(useCheatStore.getState()).toMatchObject({
      mark: 'clean',
      boardInstalled: false,
      usedCodeIds: [],
    });
  });
});
