import { describe, it, expect, beforeEach } from 'vitest';
import { useEggStore, MAP_MARK_TICKS } from './eggStore';
import { useCheatStore } from './cheatStore';
import { useGameStore } from './gameStore';
import { useNemesisStore } from './nemesisStore';
import { useNetworkStore } from './networkStore';
import { SHELL_EGGS, shellEggById } from '../data/shellEggs';

/**
 * The collection, and the three eggs that change the world.
 *
 * Prior art: `cheatStore.test.ts`. The single most important assertion in this
 * file is the negative one — a shell egg must never be able to reach the
 * honesty mark — because that separation is the only reason this store exists
 * rather than being a slice of the other one.
 */

const egg = (id: string) => shellEggById(id)!;

beforeEach(() => {
  useEggStore.getState().reset();
  useCheatStore.getState().reset();
  useNemesisStore.getState().reset();
  useNetworkStore.setState({ mapMark: null });
  useGameStore.setState((s) => ({ clock: { ...s.clock, tick: 100 } }));
});

describe('recording', () => {
  it('records on first landing', () => {
    useEggStore.getState().land(egg('degauss'));
    expect(useEggStore.getState().foundEggIds).toEqual(['degauss']);
  });

  it('does not duplicate on a re-landing', () => {
    useEggStore.getState().land(egg('degauss'));
    useEggStore.getState().land(egg('degauss'));
    expect(useEggStore.getState().foundEggIds).toEqual(['degauss']);
  });

  it('keeps discovery order', () => {
    useEggStore.getState().land(egg('sl'));
    useEggStore.getState().land(egg('coffee'));
    useEggStore.getState().land(egg('degauss'));
    expect(useEggStore.getState().foundEggIds).toEqual(['sl', 'coffee', 'degauss']);
  });

  it('clears on identity reset', () => {
    useEggStore.getState().land(egg('degauss'));
    useEggStore.getState().bumpSudo();
    useEggStore.getState().reset();
    expect(useEggStore.getState().foundEggIds).toEqual([]);
    expect(useEggStore.getState().sudoCount).toBe(0);
  });
});

describe('a shell egg is free', () => {
  it('never escalates the honesty mark', () => {
    for (const e of SHELL_EGGS) useEggStore.getState().land(e);
    expect(useCheatStore.getState().mark).toBe('clean');
  });

  it('never records itself as a debug hook', () => {
    for (const e of SHELL_EGGS) useEggStore.getState().land(e);
    expect(useCheatStore.getState().usedCodeIds).toEqual([]);
  });

  it('never provokes GHOST_7 or advances her ladder', () => {
    for (const e of SHELL_EGGS) useEggStore.getState().land(e);
    expect(useNemesisStore.getState().observedHacks).toBe(0);
    expect(useNemesisStore.getState().contacted).toBe(false);
  });
});

describe('the Tab hint is derived, not hard-coded', () => {
  it('counts only missing eggs that Tab can reach', () => {
    const allTabbable = SHELL_EGGS.filter((e) => e.discoverable);
    expect(useEggStore.getState().missingDiscoverableCount()).toBe(allTabbable.length);

    useEggStore.getState().land(allTabbable[0]!);
    expect(useEggStore.getState().missingDiscoverableCount()).toBe(allTabbable.length - 1);
  });

  it('drops to zero once every listed egg is found', () => {
    for (const e of SHELL_EGGS.filter((x) => x.discoverable)) {
      useEggStore.getState().land(e);
    }
    expect(useEggStore.getState().missingDiscoverableCount()).toBe(0);
  });
});

describe('the three that change something', () => {
  it('matrix surfaces exactly one host and says which', () => {
    const before = useNetworkStore.getState().discoveredServerIds.length;
    const out = useEggStore.getState().land(egg('matrix'));
    const after = useNetworkStore.getState().discoveredServerIds.length;
    expect(after).toBe(before + 1);
    expect(out.note).toBeTruthy();
  });

  it('matrix is honest when there is nothing left in the fog', () => {
    useNetworkStore.getState().revealAllServers();
    const out = useEggStore.getState().land(egg('matrix'));
    expect(out.note).toMatch(/no rabbit/i);
  });

  it('ping marks a free-floating anomaly, not a server', () => {
    useEggStore.getState().land(egg('ping'));
    const echo = useNetworkStore.getState().mapMark;
    expect(echo).not.toBeNull();
    expect(echo!.kind).toBe('echo');
    expect(echo!.untilTick).toBe(100 + MAP_MARK_TICKS);
    // The whole fiction is that nothing is behind the address — so it reveals
    // no host and pins to no node. It carries its own position instead, which
    // is what lets the NetMap draw it at all (an undiscovered host has no
    // visible node to attach to — the bug this shape fixes).
    expect(echo!.serverId).toBeNull();
    expect(echo!.pos).toBeTruthy();
    expect(typeof echo!.pos!.x).toBe('number');
    // And it does not discover anything.
    const discovered = useNetworkStore.getState().discoveredServerIds.length;
    useEggStore.getState().land(egg('ping'));
    expect(useNetworkStore.getState().discoveredServerIds.length).toBe(discovered);
  });

  it('the ghost echo retires itself on schedule', () => {
    useEggStore.getState().land(egg('ping'));
    useNetworkStore.getState().tickMapMark(100 + MAP_MARK_TICKS - 1);
    expect(useNetworkStore.getState().mapMark).not.toBeNull();
    useNetworkStore.getState().tickMapMark(100 + MAP_MARK_TICKS);
    expect(useNetworkStore.getState().mapMark).toBeNull();
  });

  it('elbereth raises exactly one ward and it is spent once', () => {
    useEggStore.getState().land(egg('elbereth'));
    expect(useNemesisStore.getState().wardActive).toBe(true);

    // Does not stack.
    const again = useEggStore.getState().land(egg('elbereth'));
    expect(again.note).toMatch(/does not get deeper/);

    expect(useNemesisStore.getState().consumeWard()).toBe(true);
    expect(useNemesisStore.getState().consumeWard()).toBe(false);
    expect(useNemesisStore.getState().wardActive).toBe(false);
  });

  it('leaves every other egg without a consequence', () => {
    const withEffect = new Set(['matrix', 'ping', 'elbereth']);
    for (const e of SHELL_EGGS) {
      if (withEffect.has(e.id)) continue;
      expect(useEggStore.getState().land(e).note, e.id).toBeUndefined();
    }
  });
});

describe('sudo counting', () => {
  it('counts up and persists across landings', () => {
    expect(useEggStore.getState().bumpSudo()).toBe(1);
    expect(useEggStore.getState().bumpSudo()).toBe(2);
    expect(useEggStore.getState().bumpSudo()).toBe(3);
    expect(useEggStore.getState().sudoCount).toBe(3);
  });
});
