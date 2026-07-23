/**
 * The shell collection, and the one place a shell egg becomes a mutation.
 *
 * Its own store, deliberately NOT a slice of `cheatStore`. That store's
 * `applyCheat` escalates the honesty mark, provokes GHOST_7 and delivers the
 * board mail on every single call — three things a shell joke must never do.
 * Keeping the record over here makes that a guarantee rather than an intention,
 * and a test asserts it.
 *
 * Three eggs out of twenty-six change the world, and each one is deliberately
 * tiny: a revealed host, a ghost echo on the map, one skipped intrusion. None
 * of them touches credits, trace, heat or rating. The rest are jokes and stay
 * jokes — the value of `degauss` is that it is *only* a degauss.
 *
 * The store reaches into the other stores from inside its actions. That is a
 * cycle on paper and the accepted pattern in this codebase (`networkStore` and
 * `gameStore` have imported each other since Phase 2); it holds because nothing
 * is dereferenced at module load, only inside action bodies.
 */

import { create } from 'zustand';
import { SHELL_EGGS } from '../data/shellEggs';
import type { ShellEggDef } from '../types/shellEgg';
import { useGameStore } from './gameStore';
import { useNemesisStore } from './nemesisStore';
import { useNetworkStore } from './networkStore';
import { useUIStore } from './uiStore';

/**
 * How long an egg's map marker stays up.
 *
 * Deliberately far longer than any cue: `matrix` blacks the screen out for six
 * seconds and surfaces its host on the first frame, so a marker that expired
 * with the rain would have spent its whole life behind the rain. 150 ticks is
 * over a minute at 1x — long enough that the player finds it after the screen
 * comes back, whenever they get round to looking.
 */
export const MAP_MARK_TICKS = 150;

/** What landing an egg did, so the shell can report honestly. */
export interface EggOutcome {
  /** Extra line for the shell when the egg actually changed something. */
  note?: string;
}

interface EggState {
  /** Eggs the player has landed, in discovery order. Persisted. */
  foundEggIds: string[];
  /**
   * How many times the player has tried `sudo`. Persisted, because the third
   * one is answered by somebody other than root and that beat must not re-fire
   * on every reload.
   */
  sudoCount: number;

  /**
   * Land an egg: record it, and apply its consequence if it has one.
   *
   * Idempotent in the record, not in the effect — re-typing an egg replays it,
   * because the collection records discovery rather than a consumable.
   */
  land: (def: ShellEggDef) => EggOutcome;

  /** `sudo` was typed. Returns the new count. */
  bumpSudo: () => number;

  hasFound: (id: string) => boolean;
  /** How many still-missing eggs are reachable by Tab-completion. */
  missingDiscoverableCount: () => number;
  reset: () => void;
}

export const useEggStore = create<EggState>((set, get) => ({
  foundEggIds: [],
  sudoCount: 0,

  land: (def) => {
    const firstFind = !get().foundEggIds.includes(def.id);
    if (firstFind) {
      set((s) => ({ foundEggIds: [...s.foundEggIds, def.id] }));
      // Acknowledge EVERY new discovery, not just the ones with a consequence.
      // Previously only matrix/ping/elbereth toasted (about their effect), so a
      // player who found a cosmetic egg got no confirmation it counted — and if
      // their first find happened to be a consequence egg, it looked like only
      // the first find was ever announced. A collection you cannot see fill up
      // is not a collection.
      //
      // Pushed FIRST, so for the three consequence eggs it reads "found it →
      // here's what it did" rather than the reverse. Deliberately terse and
      // short-lived: it is a receipt, not an event.
      const total = SHELL_EGGS.length;
      const count = get().foundEggIds.length;
      useUIStore.getState().pushToast({
        kind: 'info',
        title: `SHELL RESPONSE ▸ ${def.title}`,
        body: `${count} / ${total} found · trophies › SHELL`,
        ttl: 4000,
      });
    }
    return dispatch(def);
  },

  bumpSudo: () => {
    const n = get().sudoCount + 1;
    set({ sudoCount: n });
    return n;
  },

  hasFound: (id) => get().foundEggIds.includes(id),

  missingDiscoverableCount: () => {
    const found = new Set(get().foundEggIds);
    return SHELL_EGGS.filter((e) => !found.has(e.id) && e.discoverable).length;
  },

  reset: () => set({ foundEggIds: [], sudoCount: 0 }),
}));

/**
 * Egg → consequence.
 *
 * Applied at trigger time, never at animation end: a cue the player interrupts
 * must not be able to swallow the thing it was announcing. And every branch
 * that changes something also pushes a toast, because a drawn effect may never
 * be the only channel for a mechanic (§8a.15).
 */
function dispatch(def: ShellEggDef): EggOutcome {
  switch (def.id) {
    case 'matrix':
      return followTheWhiteRabbit();
    case 'ping':
      return ghostEcho();
    case 'elbereth':
      return engraveWard();
    default:
      return {};
  }
}

/**
 * The last line of the joke, made real: one host you have not found yet comes
 * out of the fog. Permanent — the rain showed you something true, and taking it
 * back afterwards would make the whole egg a tease.
 */
function followTheWhiteRabbit(): EggOutcome {
  const net = useNetworkStore.getState();
  const hidden = net.servers.filter(
    (s) => s.id !== 'gateway' && !net.discoveredServerIds.includes(s.id),
  );
  if (hidden.length === 0) {
    return { note: 'no rabbit. you have already seen every hole on this wire.' };
  }
  // Seeded off the tick rather than Math.random so the same frame of a run
  // resolves the same way — the rest of the world is seeded, and a reload that
  // hands you a different host would read as a bug.
  const tick = useGameStore.getState().clock.tick;
  const pick = hidden[tick % hidden.length]!;
  net.discoverServer(pick.id);
  // The discovery lands NOW — an interrupted cue must never swallow it — but
  // the rain is about to cover the screen for six seconds, so the arrival needs
  // something that is still on the map when the player can see again.
  net.setMapMark({
    ip: pick.ip,
    serverId: pick.id,
    kind: 'rabbit',
    untilTick: tick + MAP_MARK_TICKS,
  });
  useUIStore.getState().pushToast({
    kind: 'event',
    title: 'follow_the_white_rabbit',
    // Outlives the rain by a wide margin for the same reason the mark does.
    body: `${pick.name} · ${pick.ip} — surfaced out of the rain. it is flagged on your map.`,
    ttl: 14000,
  });
  return { note: `${pick.name} (${pick.ip}) is flagged on your map` };
}

/** The `ttl=0` reply. A real address, on the map, for a while. */
function ghostEcho(): EggOutcome {
  const net = useNetworkStore.getState();
  const tick = useGameStore.getState().clock.tick;
  const candidates = net.servers.filter(
    (s) => s.id !== 'gateway' && !net.discoveredServerIds.includes(s.id),
  );
  const host = candidates.length > 0 ? candidates[tick % candidates.length]! : null;
  const ip = host ? host.ip : `10.${tick % 254}.${(tick * 7) % 254}.0`;
  net.setMapMark({
    ip,
    serverId: host?.id ?? null,
    kind: 'echo',
    untilTick: tick + MAP_MARK_TICKS,
  });
  useUIStore.getState().pushToast({
    kind: 'warning',
    title: `echo from ${ip}`,
    body: `ttl=0 — it is on your map for ${MAP_MARK_TICKS} ticks. it should not be.`,
    ttl: 9000,
  });
  return { note: `${ip} marked on the map · ${MAP_MARK_TICKS}t` };
}

/** One skipped intrusion. Does not stack, and moves no beat of her ladder. */
function engraveWard(): EggOutcome {
  const nem = useNemesisStore.getState();
  if (nem.wardActive) {
    return { note: 'the engraving is still there. it does not get deeper.' };
  }
  nem.raiseWard();
  useUIStore.getState().pushToast({
    kind: 'event',
    title: 'ELBERETH',
    body: 'the next intrusion turns around. one only.',
    ttl: 6000,
  });
  return { note: 'the next intrusion turns around' };
}
