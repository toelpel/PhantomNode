import type {
  LoadoutEntry,
  PlayerHardware,
  Software,
  SoftwareCategory,
} from '../types/player';
import { RequirementsEngine } from './RequirementsEngine';

/**
 * Pure loadout math. Your gateway has a hard number of tool slots (cpuSlots);
 * before a hack you pick which tools to load, up to that cap. "Bring everything"
 * is no longer free — the archetype you scouted (Fortress/Maze/…) is a question
 * with a priced answer. No React, no store.
 *
 * A tool claims one slot (the cap is "how many tools", a clear mental model);
 * hardware depth (cpuLevel) still powers the tools you DO bring — see L3.
 */

export interface LoadoutCheck {
  valid: boolean;
  slotsUsed: number;
  cap: number;
}

/**
 * Hard ceiling on how many tools you can BRING, independent of how much CPU you
 * buy. This is what keeps the loadout a decision at max hardware: with fewer
 * slots than there are tool categories, you always leave something behind.
 * Buying cpuSlots past this still raises the CPU compute budget
 * (cpuSlots × cpuLevel) so heavier tools run — hardware buys DEPTH, not breadth.
 * The single lever to retune how hard the constraint bites.
 */
export const MAX_LOADOUT_SLOTS = 4;

// Priority when auto-filling a default kit — the tools a typical breach leans on
// first (front door + access), then the situational ones.
const DEFAULT_PRIORITY: SoftwareCategory[] = [
  'proxy_bypass',
  'password_cracker',
  'file_copier',
  'log_deleter',
  'lan',
  'bank_tool',
  'ai_disrupter',
  'ip_spoofer',
];

/**
 * Categories that are INSTRUMENTS, not payloads: they read the situation rather
 * than act on it, they work from the moment they're owned, and they never claim
 * a slot. Spending one of four combat slots on "being able to read the trace
 * dial" is a trap dressed as a decision — so the picker doesn't offer it and
 * `normalize` drops it out of any kit saved before this rule existed.
 * See `engine/TraceReadout` for what the Trace-Tracker actually gates.
 */
export const INSTRUMENT_CATEGORIES: ReadonlySet<SoftwareCategory> = new Set([
  'trace_tracker',
]);

export const LoadoutEngine = {
  /** Slots a single tool claims. Flat 1 → the cap is a tool count. */
  slotsCost(_tool: Software): number {
    return 1;
  },

  /** Total slots a set of tools claims. */
  totalSlots(tools: Software[]): number {
    return tools.reduce((n, t) => n + this.slotsCost(t), 0);
  },

  /**
   * The per-hack tool-slot cap: your cpuSlots, but never more than
   * MAX_LOADOUT_SLOTS — so the choice survives a maxed-out gateway. cpuSlots
   * bought past the cap still power the tools you DO bring (compute depth).
   */
  capFor(hw: PlayerHardware): number {
    return Math.max(1, Math.min(MAX_LOADOUT_SLOTS, hw.cpuSlots));
  },

  /** Does this set of tools fit the gateway's slot budget? */
  validate(tools: Software[], hw: PlayerHardware): LoadoutCheck {
    const slotsUsed = this.totalSlots(tools);
    const cap = this.capFor(hw);
    return { valid: slotsUsed <= cap, slotsUsed, cap };
  },

  /**
   * The one tool per category worth bringing: the highest-version RUNNABLE tool
   * in each, in priority order. Versions are a strict upgrade ladder at a flat
   * one-slot cost, and `playerStore.usableSoftware` only ever hands the session
   * the newest loaded version of a category — so an older copy in the kit is a
   * slot that does nothing. "Runnable" matters as much as "newest": when v4
   * wants a GPU the gateway lacks, the best tool is the v2 it can actually run.
   */
  bestRunnable(software: Software[], hw: PlayerHardware): Software[] {
    const bestByCat = new Map<SoftwareCategory, Software>();
    for (const s of software) {
      if (INSTRUMENT_CATEGORIES.has(s.category)) continue;
      if (!RequirementsEngine.canRun(s, hw)) continue;
      const cur = bestByCat.get(s.category);
      if (!cur || s.version > cur.version) bestByCat.set(s.category, s);
    }
    const out: Software[] = [];
    for (const cat of DEFAULT_PRIORITY) {
      const t = bestByCat.get(cat);
      if (t) {
        out.push(t);
        bestByCat.delete(cat);
      }
    }
    // Defensive: a category added to the type but not to DEFAULT_PRIORITY still
    // belongs in the picker rather than vanishing from the game.
    return [...out, ...bestByCat.values()];
  },

  /**
   * Fold a kit onto what's actually worth carrying: one entry per category,
   * always the best runnable version, entries whose category has nothing
   * runnable dropped. Keeps a saved kit honest after a tool upgrade or a
   * hardware change — without this, buying v2 leaves the v1 you picked last
   * session silently occupying a slot it can no longer use.
   */
  normalize(
    loadout: LoadoutEntry[],
    software: Software[],
    hw: PlayerHardware,
  ): LoadoutEntry[] {
    const best = new Map(
      this.bestRunnable(software, hw).map((s) => [s.category, s]),
    );
    const out: LoadoutEntry[] = [];
    const seen = new Set<SoftwareCategory>();
    for (const entry of loadout) {
      if (seen.has(entry.category)) continue;
      const t = best.get(entry.category);
      if (!t) continue;
      seen.add(entry.category);
      out.push({ category: t.category, toolId: t.id });
    }
    return out;
  },

  /** Do two kits hold the same tools in the same order? */
  sameLoadout(a: LoadoutEntry[], b: LoadoutEntry[]): boolean {
    return (
      a.length === b.length && a.every((l, i) => l.toolId === b[i].toolId)
    );
  },

  /**
   * A sensible best-affordable kit: the best runnable tool per category, in
   * priority order, filled up to the slot cap. Used when the player doesn't
   * build a loadout by hand (and for save-compat).
   */
  defaultLoadout(software: Software[], hw: PlayerHardware): LoadoutEntry[] {
    return this.bestRunnable(software, hw)
      .slice(0, this.capFor(hw))
      .map((t) => ({ category: t.category, toolId: t.id }));
  },
};
