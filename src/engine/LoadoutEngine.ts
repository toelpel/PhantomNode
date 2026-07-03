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
  'trace_tracker',
  'ip_spoofer',
];

export const LoadoutEngine = {
  /** Slots a single tool claims. Flat 1 → the cap is a tool count. */
  slotsCost(_tool: Software): number {
    return 1;
  },

  /** Total slots a set of tools claims. */
  totalSlots(tools: Software[]): number {
    return tools.reduce((n, t) => n + this.slotsCost(t), 0);
  },

  /** The per-hack tool-slot cap for this gateway (cpuSlots, floored at 1). */
  capFor(hw: PlayerHardware): number {
    return Math.max(1, hw.cpuSlots);
  },

  /** Does this set of tools fit the gateway's slot budget? */
  validate(tools: Software[], hw: PlayerHardware): LoadoutCheck {
    const slotsUsed = this.totalSlots(tools);
    const cap = this.capFor(hw);
    return { valid: slotsUsed <= cap, slotsUsed, cap };
  },

  /**
   * A sensible best-affordable kit: the best runnable tool per category, in
   * priority order, filled up to the slot cap. Used when the player doesn't
   * build a loadout by hand (and for save-compat).
   */
  defaultLoadout(software: Software[], hw: PlayerHardware): LoadoutEntry[] {
    const cap = this.capFor(hw);
    const bestByCat = new Map<SoftwareCategory, Software>();
    for (const s of software) {
      if (!RequirementsEngine.canRun(s, hw)) continue;
      const cur = bestByCat.get(s.category);
      if (!cur || s.version > cur.version) bestByCat.set(s.category, s);
    }
    const out: LoadoutEntry[] = [];
    for (const cat of DEFAULT_PRIORITY) {
      if (out.length >= cap) break;
      const t = bestByCat.get(cat);
      if (t) out.push({ category: cat, toolId: t.id });
    }
    return out;
  },
};
