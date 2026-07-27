import { beforeEach } from 'vitest';

// ── Global test isolation harness ───────────────────────────────────────────
//
// Every Zustand store and several engines keep state on a *module singleton*.
// The suite runs with `fileParallelism: false` (see vitest.config.ts) in one
// shared module registry, so whatever a test leaves behind — a discovered
// server, a found egg, a rolled world seed, a lingering toast — is still there
// when the next test runs, even in a different file. That is invisible in the
// canonical file order and detonates the moment the order changes: run the suite
// with `--sequence.shuffle` and order-dependent tests start failing (e.g. the
// matrix egg "surfaces one host" count going off by one because the host was
// already discovered by an earlier file).
//
// `fileParallelism: false` only *serialises* files; it never *resets* anything.
// This harness closes the gap: it captures each singleton's pristine state once,
// here at setup load (before any test has run), and restores it before every
// single test — so each test starts from the same clean, deterministic world
// regardless of what ran before it. Tests that need specific state still set it
// in their own `beforeEach`, which runs *after* this one.
//
// Restore uses a fresh shallow copy so a test mutating a top-level field can
// never corrupt the baseline. Nested values are shared with the snapshot, which
// is safe because the codebase updates store state immutably (Zustand
// convention) — nothing mutates a nested array/object in place.

import { setWorldSeed, FileSystemEngine } from '../engine/FileSystemEngine';
import { setUndiscoveredHooks } from '../engine/CheatEngine';
import { CHEATS } from '../data/cheats';

import { useCheatStore } from '../store/cheatStore';
import { useEggStore } from '../store/eggStore';
import { useFxStore } from '../store/fxStore';
import { useGameStore } from '../store/gameStore';
import { useIrcStore } from '../store/ircStore';
import { useLegalStore } from '../store/legalStore';
import { useMobileStore } from '../store/mobileStore';
import { useMusicStore } from '../store/musicStore';
import { useNemesisStore } from '../store/nemesisStore';
import { useNetworkStore } from '../store/networkStore';
import { usePlayerStore } from '../store/playerStore';
import { usePlotStore } from '../store/plotStore';
import { usePwaStore } from '../store/pwaStore';
import { useUIStore } from '../store/uiStore';

type ResettableStore = {
  getState: () => Record<string, unknown>;
  setState: (state: Record<string, unknown>, replace: true) => void;
};

const STORES = [
  useCheatStore,
  useEggStore,
  useFxStore,
  useGameStore,
  useIrcStore,
  useLegalStore,
  useMobileStore,
  useMusicStore,
  useNemesisStore,
  useNetworkStore,
  usePlayerStore,
  usePlotStore,
  usePwaStore,
  useUIStore,
] as unknown as ResettableStore[];

// Pristine snapshot per store — captured once, before any test mutates a store.
// A shallow copy keeps the (stable) action functions alongside the initial data.
const PRISTINE = STORES.map((s) => ({ ...s.getState() }));

beforeEach(() => {
  for (let i = 0; i < STORES.length; i++) {
    STORES[i]!.setState({ ...PRISTINE[i]! }, true);
  }
  // Engine module state that production stores drive at runtime and that leaks
  // the same way. World seed back to the production default; drop the built-file
  // cache so the seed change takes effect; undiscovered-hooks snapshot back to
  // "nothing found yet" (all codes), the fresh-game baseline.
  setWorldSeed(0);
  FileSystemEngine.clearCache();
  setUndiscoveredHooks(CHEATS.map((c) => c.id));
});
