import { describe, it, expect, beforeEach } from 'vitest';
import { useCheatStore } from './cheatStore';
import { useGameStore } from './gameStore';
import { useNetworkStore } from './networkStore';
import { usePlayerStore } from './playerStore';
import { useUIStore } from './uiStore';
import { CHEATS } from '../data/cheats';
import { SOFTWARE_CATALOG } from '../data/software';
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
    // A toast NAMING the hook must exist — not necessarily the last one: the
    // first hook applied in a clean world also delivers the debug-board mail,
    // whose toast lands afterward. (`some`, not `at(-1)`, so the test doesn't
    // depend on that ordering — or on the board mail having already fired.)
    const named = useUIStore
      .getState()
      .toasts.some((t) => t.title.toLowerCase().includes(cosmetic.code.toLowerCase()));
    expect(named).toBe(true);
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

// ── economy and world effects ────────────────────────────────────────────────
//
// One case per effect kind, asserting the observable outcome rather than the
// descriptor — the descriptor is already covered by the catalog test.

const withEffect = <K extends CheatDef['effect']['kind']>(kind: K) =>
  CHEATS.find((c) => c.effect.kind === kind)!;

describe('cheatStore — economy and world effects', () => {
  beforeEach(() => {
    useCheatStore.getState().reset();
    useGameStore.setState({ credits: 0, clock: { tick: 0, speed: 1, paused: false } });
    usePlayerStore.setState({ heat: 0, software: [] });
    useNetworkStore.setState({ discoveredServerIds: ['gateway'] });
    useUIStore.setState({ toasts: [] });
  });

  it('the heat-wipe hook clears heat and pays in one action', () => {
    usePlayerStore.setState({ heat: 72 });
    const hook = withEffect('heat_wipe');
    const amount = (hook.effect as { amount: number }).amount;

    useCheatStore.getState().applyCheat(hook);

    expect(usePlayerStore.getState().heat).toBe(0);
    expect(useGameStore.getState().credits).toBe(amount);
  });

  it('the map hook surfaces every host on the wire', () => {
    useCheatStore.getState().applyCheat(withEffect('reveal_map'));

    const { servers, discoveredServerIds } = useNetworkStore.getState();
    expect(discoveredServerIds).toHaveLength(servers.length);
    for (const s of servers) expect(discoveredServerIds).toContain(s.id);
  });

  it('the clock hook only ever sets a speed the game supports', () => {
    const hook = withEffect('clock_speed');
    useCheatStore.getState().applyCheat(hook);
    expect([1, 2, 4]).toContain(useGameStore.getState().clock.speed);
    expect(useGameStore.getState().clock.speed).toBe(
      (hook.effect as { speed: number }).speed,
    );
  });

  it('the loadout hook installs every tool in the catalogue, free', () => {
    useGameStore.setState({ credits: 0 });
    useCheatStore.getState().applyCheat(withEffect('full_loadout'));

    const owned = usePlayerStore.getState().software.map((s) => s.id);
    for (const tool of SOFTWARE_CATALOG) expect(owned).toContain(tool.id);
    // It costs nothing — the hook ignores the price the store quotes back.
    expect(useGameStore.getState().credits).toBe(0);
  });

  it('the loadout hook is safe to fire twice — no duplicate tools', () => {
    const hook = withEffect('full_loadout');
    useCheatStore.getState().applyCheat(hook);
    useCheatStore.getState().applyCheat(hook);

    const owned = usePlayerStore.getState().software.map((s) => s.id);
    expect(new Set(owned).size).toBe(owned.length);
  });

  it('the immunity hook opens a window and reports it', () => {
    useGameStore.setState({ clock: { tick: 500, speed: 1, paused: false } });
    const hook = withEffect('trace_immunity');
    const ticks = (hook.effect as { ticks: number }).ticks;

    const outcome = useCheatStore.getState().applyCheat(hook);

    expect(outcome.applied).toBe(true);
    expect(useCheatStore.getState().traceImmuneUntilTick).toBe(500 + ticks);
    expect(useCheatStore.getState().isTraceImmune(500)).toBe(true);
    expect(useCheatStore.getState().isTraceImmune(500 + ticks)).toBe(false);
  });

  it('an already-running immunity reports its remainder instead of re-arming', () => {
    // Otherwise a player burns a code on a window they already have open.
    useGameStore.setState({ clock: { tick: 500, speed: 1, paused: false } });
    const hook = withEffect('trace_immunity');
    useCheatStore.getState().applyCheat(hook);
    const armedAt = useCheatStore.getState().traceImmuneUntilTick;

    useGameStore.setState({ clock: { tick: 520, speed: 1, paused: false } });
    const again = useCheatStore.getState().applyCheat(hook);

    expect(again.applied).toBe(false);
    expect(again.note).toMatch(/already live/);
    expect(useCheatStore.getState().traceImmuneUntilTick).toBe(armedAt);
  });

  it('a lapsed immunity re-arms normally', () => {
    useGameStore.setState({ clock: { tick: 0, speed: 1, paused: false } });
    const hook = withEffect('trace_immunity');
    const ticks = (hook.effect as { ticks: number }).ticks;
    useCheatStore.getState().applyCheat(hook);

    useGameStore.setState({ clock: { tick: ticks + 10, speed: 1, paused: false } });
    const again = useCheatStore.getState().applyCheat(hook);

    expect(again.applied).toBe(true);
    expect(useCheatStore.getState().traceImmuneUntilTick).toBe(ticks + 10 + ticks);
  });

  it('layer skips bank and are spent one per breach', () => {
    const hook = withEffect('skip_layer');
    useCheatStore.getState().applyCheat(hook);
    useCheatStore.getState().applyCheat(hook);
    expect(useCheatStore.getState().pendingLayerSkips).toBe(2);

    expect(useCheatStore.getState().consumeLayerSkip()).toBe(1);
    expect(useCheatStore.getState().pendingLayerSkips).toBe(1);
    expect(useCheatStore.getState().consumeLayerSkip()).toBe(1);
    expect(useCheatStore.getState().consumeLayerSkip()).toBe(0);
  });

  it('lives bank and are spent one per seizure', () => {
    const hook = withEffect('extra_life');
    useCheatStore.getState().applyCheat(hook);
    expect(useCheatStore.getState().extraLives).toBe(1);

    expect(useCheatStore.getState().consumeExtraLife()).toBe(true);
    expect(useCheatStore.getState().extraLives).toBe(0);
    // Nothing left to spend — the next seizure stands.
    expect(useCheatStore.getState().consumeExtraLife()).toBe(false);
  });

  it('every catalogue entry has an effect the dispatcher handles', () => {
    // The exhaustive switch makes this a compile-time guarantee; this asserts
    // it at runtime too, so a catalogue entry can never fire and do nothing.
    for (const c of CHEATS) {
      useCheatStore.getState().reset();
      expect(() => useCheatStore.getState().applyCheat(c), c.id).not.toThrow();
      expect(useCheatStore.getState().usedCodeIds, c.id).toContain(c.id);
    }
  });
});

describe('the mark is soft', () => {
  beforeEach(() => {
    useCheatStore.getState().reset();
    useUIStore.setState({ achievements: [], toasts: [] });
  });

  it('trophies keep unlocking after a run is marked', async () => {
    // "Soft" is the whole design. If cheating ever confiscated the things a
    // player earned honestly beforehand, the mark would stop being bookkeeping
    // and start being a punishment.
    const { checkAchievements } = await import('../engine/Achievements');
    useCheatStore.getState().applyCheat(god);
    expect(useCheatStore.getState().mark).toBe('compromised');

    usePlayerStore.setState({ totalHacks: 12 });
    checkAchievements();

    expect(useUIStore.getState().achievements).toContain('first_blood');
    expect(useUIStore.getState().achievements).toContain('veteran');
  });
});

describe('GHOST_7 notices the god hooks', () => {
  beforeEach(async () => {
    useCheatStore.getState().reset();
    const { useNemesisStore } = await import('./nemesisStore');
    useNemesisStore.setState({ hostility: 0, observedHacks: 0 });
    useUIStore.setState({ toasts: [] });
  });

  const hostility = async () =>
    (await import('./nemesisStore')).useNemesisStore.getState().hostility;

  it('a god hook raises hostility', async () => {
    useCheatStore.getState().applyCheat(god);
    expect(await hostility()).toBeGreaterThan(0);
  });

  it('the bump is proportionate — one busy hack\'s worth, not a detonation', async () => {
    useCheatStore.getState().applyCheat(god);
    // observeHack moves her 2–10 per job; this must live in that neighbourhood.
    expect(await hostility()).toBeLessThanOrEqual(15);
  });

  it('comfort and cosmetic hooks never touch her', async () => {
    useCheatStore.getState().applyCheat(cosmetic);
    useCheatStore.getState().applyCheat(comfort);
    expect(await hostility()).toBe(0);
  });

  it('only the first god hook costs — the price is paid once', async () => {
    useCheatStore.getState().applyCheat(god);
    const after = await hostility();

    for (const c of CHEATS.filter((c) => c.class === 'god')) {
      useCheatStore.getState().applyCheat(c);
    }

    expect(await hostility()).toBe(after);
  });

  it('cannot skip a beat of her story arc', async () => {
    // The ladder keys on observedHacks, not hostility, so a provocation makes
    // her louder without moving the arc. Structural, and worth pinning.
    const { useNemesisStore } = await import('./nemesisStore');
    useCheatStore.getState().applyCheat(god);
    expect(useNemesisStore.getState().observedHacks).toBe(0);
    expect(useNemesisStore.getState().contacted).toBe(false);
  });

  it('speaks up when it happens', () => {
    useCheatStore.getState().applyCheat(god);
    const titles = useUIStore.getState().toasts.map((t) => t.title);
    expect(titles).toContain('GHOST_7');
  });
});
