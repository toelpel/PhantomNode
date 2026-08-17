/**
 * The debug hooks the previous owner left in the gateway.
 *
 * Own store, own domain (House Rules). This is the **single place** a
 * `CheatEffect` descriptor becomes a mutation — `CheatEngine` resolves and
 * answers questions, and everything that actually changes the world happens
 * here. That split is what keeps `src/engine` free of store writes and makes
 * the whole matching layer testable without a shell or a store.
 *
 * The store reaches into `gameStore` from inside its actions. That is a cycle
 * on paper, and the accepted pattern in this codebase — `networkStore` and
 * `gameStore` have imported each other since Phase 2. It holds because nothing
 * is dereferenced at module load, only inside action bodies.
 */

import { create } from 'zustand';
import type { CheatDef, CheatOutcome, SaveMark } from '../types/cheat';
import { CheatEngine, setUndiscoveredHooks } from '../engine/CheatEngine';
import { CHEATS } from '../data/cheats';
import { SOFTWARE_CATALOG } from '../data/software';
import { useGameStore } from './gameStore';
import { useNemesisStore } from './nemesisStore';
import { useNetworkStore } from './networkStore';
import { usePlayerStore } from './playerStore';
import { useUIStore } from './uiStore';

/**
 * Hostility the first god-class hook costs.
 *
 * Calibrated against `observeHack`, which moves her 2–10 per job: this is
 * roughly one busy hack's worth of resentment. Enough to be felt — it can
 * carry a player over the intrusion threshold — and nowhere near enough to
 * detonate the arc.
 */
const GHOST_PROVOCATION = 12;

interface CheatState {
  /** Hooks the player has landed, in discovery order. Persisted. */
  usedCodeIds: string[];
  /**
   * The PHANTOM DEBUG BOARD is installed. Gates the collection tab and nothing
   * else — the hooks themselves work whether or not the board is in.
   */
  boardInstalled: boolean;
  /** Soft honesty mark. Escalates only. Persisted. */
  mark: SaveMark;

  /**
   * Absolute tick the trace-immunity window closes on, or null.
   *
   * Absolute, never a countdown: the clock advances by `speed`, so a
   * decrementing counter would run out at a different wall-clock moment at 4×
   * than at 1×, and a `tick % N` schedule would miss the close entirely.
   */
  traceImmuneUntilTick: number | null;
  /** Gateway seizures the player can walk away from. */
  extraLives: number;
  /** Security layers banked for upcoming breaches, one consumed per connect. */
  pendingLayerSkips: number;
  /**
   * GHOST_7 has already noticed the god hooks. One-shot: the price is paid on
   * the first, not on every one after it.
   */
  provokedGhost: boolean;

  /** True while the trace is not climbing. */
  isTraceImmune: (tick: number) => boolean;
  /**
   * Spend one banked layer skip. Called at connect; returns how many layers
   * come off this breach (0 or 1).
   */
  consumeLayerSkip: () => number;
  /**
   * Spend a life instead of losing the gateway. Returns false when there is
   * none to spend, in which case the seizure stands.
   */
  consumeExtraLife: () => boolean;

  /**
   * Fire a hook. Idempotent in cost but not in effect: re-typing a code you
   * already own re-applies it and re-marks nothing, because the price is paid
   * once and the collection records discovery rather than a consumable.
   */
  applyCheat: (def: CheatDef) => CheatOutcome;

  /** Opening the board mail installs it. */
  installBoard: () => void;

  hasUsed: (id: string) => boolean;

  reset: () => void;
}

/**
 * Keep the hint layer's snapshot aligned with what the player still has to
 * find. Subscribed rather than called from `applyCheat`, so a save load — which
 * writes the store directly — updates it too.
 */
function publishUndiscovered(usedCodeIds: readonly string[]): void {
  const used = new Set(usedCodeIds);
  setUndiscoveredHooks(CHEATS.filter((c) => !used.has(c.id)).map((c) => c.id));
}

export const useCheatStore = create<CheatState>((set, get) => ({
  usedCodeIds: [],
  boardInstalled: false,
  mark: 'clean',
  traceImmuneUntilTick: null,
  extraLives: 0,
  pendingLayerSkips: 0,
  provokedGhost: false,

  isTraceImmune: (tick) =>
    CheatEngine.isEffectLive(get().traceImmuneUntilTick, tick),

  consumeLayerSkip: () => {
    const n = get().pendingLayerSkips;
    if (n <= 0) return 0;
    set({ pendingLayerSkips: n - 1 });
    return 1;
  },

  consumeExtraLife: () => {
    const n = get().extraLives;
    if (n <= 0) return false;
    set({ extraLives: n - 1 });
    return true;
  },

  applyCheat: (def) => {
    const firstUse = !get().usedCodeIds.includes(def.id);
    const outcome = dispatch(def);

    if (firstUse) {
      set((s) => ({
        usedCodeIds: [...s.usedCodeIds, def.id],
        mark: CheatEngine.escalateMark(s.mark, CheatEngine.markFor(def.class)),
      }));
    }

    // The hook's own toast goes FIRST. Everything below is a reaction to it —
    // she answers it, the mail arrives because of it — and toasts stack in the
    // order they are pushed, so anything else going first reads as the world
    // responding to something the player has not been told happened yet.
    useUIStore.getState().pushToast({
      kind: 'event',
      title: `HOOK — ${def.code.toUpperCase()}`,
      body: outcome.note ?? def.title,
      ttl: 6000,
    });

    // The gateway was hers first, and GHOST_7.manifesto already says every door
    // you open, she opened years ago and left open for you. Reaching for the
    // god-class hooks is walking around inside her old work, and she notices.
    //
    // Once, not every time — the price is paid on the first, like the mark. And
    // through `provoke`, which moves how she feels without touching the hack
    // count her story ladder keys on: she can get louder, but no beat is
    // skipped. "Soft" has to mean soft here too, or the mark stops being the
    // honest lever and becomes a trap door.
    if (def.class === 'god' && !get().provokedGhost) {
      set({ provokedGhost: true });
      useNemesisStore.getState().provoke(GHOST_PROVOCATION);
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'GHOST_7',
        body: 'that door was mine. i wondered how long it would take you.',
        ttl: 7000,
      });
    }

    // The board arrives on the first hook the player ever lands, whatever it
    // was. Delivery is idempotent on the far side, so this is safe to call on
    // every hook rather than only on the first.
    useGameStore.getState().deliverCheatBoardMail();

    return outcome;
  },

  installBoard: () => set({ boardInstalled: true }),

  hasUsed: (id) => get().usedCodeIds.includes(id),

  reset: () =>
    set({
      usedCodeIds: [],
      boardInstalled: false,
      mark: 'clean',
      traceImmuneUntilTick: null,
      extraLives: 0,
      pendingLayerSkips: 0,
      provokedGhost: false,
    }),
}));

/**
 * Descriptor → mutation. The exhaustive switch is deliberate: adding an effect
 * kind to the union without teaching this function about it is a type error,
 * which is the guarantee behind "no catalog entry has an effect the store
 * cannot dispatch".
 */
function dispatch(def: CheatDef): CheatOutcome {
  const effect = def.effect;
  switch (effect.kind) {
    case 'cosmetic':
      return { applied: true };

    case 'credits':
      useGameStore.getState().addCredits(effect.amount);
      return { applied: true, note: `¢${effect.amount.toLocaleString()} credited` };

    case 'heat_wipe': {
      // addHeat clamps at zero, so an over-subtraction is the clean way to
      // say "all of it" without reaching past the store's own guard rails.
      const before = usePlayerStore.getState().heat;
      usePlayerStore.getState().addHeat(-100);
      useGameStore.getState().addCredits(effect.amount);
      return {
        applied: true,
        note: `¢${effect.amount.toLocaleString()} credited · heat ${Math.round(before)} → 0`,
      };
    }

    case 'reveal_map': {
      const net = useNetworkStore.getState();
      const before = net.discoveredServerIds.length;
      net.revealAllServers();
      const after = useNetworkStore.getState().discoveredServerIds.length;
      return { applied: true, note: `${after - before} host(s) surfaced · ${after} on the wire` };
    }

    case 'clock_speed':
      // The clock only runs at the speeds the game already supports; a hook
      // that invented a new one would break every schedule downstream of it.
      useGameStore.getState().setSpeed(effect.speed);
      return { applied: true, note: `clock → ${effect.speed}×` };

    case 'full_loadout': {
      // buySoftware adds the tool and merely *reports* its price — the caller
      // is what normally deducts. Ignoring the quote is how the hook pays
      // nothing, without a second grant path to keep in sync.
      //
      // …and it bypasses the fence's standing gate (#323) for the same reason:
      // a debug hook is a door the previous owner left in the machine, not the
      // market's goodwill. A compromised run would otherwise be quietly handed
      // a smaller arsenal than the hook promises.
      const player = usePlayerStore.getState();
      let granted = 0;
      for (const tool of SOFTWARE_CATALOG) {
        if (player.buySoftware(tool.id, { bypassStanding: true }).ok) granted++;
      }
      return { applied: true, note: `${granted} tool(s) installed` };
    }

    case 'trace_immunity': {
      const tick = useGameStore.getState().clock.tick;
      const until = useCheatStore.getState().traceImmuneUntilTick;
      // Already running: report the remaining window rather than silently
      // re-arming, so a player cannot waste a code they already spent.
      if (CheatEngine.isEffectLive(until, tick)) {
        return {
          applied: false,
          note: `already live — ${CheatEngine.remainingTicks(until, tick)}t remaining`,
        };
      }
      useCheatStore.setState({ traceImmuneUntilTick: tick + effect.ticks });
      return { applied: true, note: `trace frozen for ${effect.ticks}t` };
    }

    case 'skip_layer': {
      const banked = useCheatStore.getState().pendingLayerSkips + 1;
      useCheatStore.setState({ pendingLayerSkips: banked });
      return { applied: true, note: `${banked} layer skip(s) banked` };
    }

    case 'extra_life': {
      const lives = useCheatStore.getState().extraLives + 1;
      useCheatStore.setState({ extraLives: lives });
      return { applied: true, note: `${lives} ${lives === 1 ? 'life' : 'lives'} banked` };
    }
  }
}

// Publish the initial snapshot, then keep it current for the life of the app.
publishUndiscovered(useCheatStore.getState().usedCodeIds);
useCheatStore.subscribe((s) => publishUndiscovered(s.usedCodeIds));
