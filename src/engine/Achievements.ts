import { useGameStore } from '../store/gameStore';
import { useNetworkStore } from '../store/networkStore';
import { usePlayerStore } from '../store/playerStore';
import { useUIStore } from '../store/uiStore';
import { useEggStore } from '../store/eggStore';
import { SHELL_EGGS } from '../data/shellEggs';

/**
 * Snapshot of the player-facing state each achievement is graded against.
 * Built once per check so every predicate reads a consistent frame.
 */
export interface AchievementContext {
  totalHacks: number;
  completedMissions: number;
  credits: number;
  rating: number;
  traceEscapes: number;
  hackedServers: number;
  helixCleared: number;
  vanceCleared: number;
  /** Shell easter eggs found. See `data/shellEggs`. */
  shellEggs: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  /**
   * Hidden until earned — the trophy case shows it as a locked mystery so
   * faction alignments stay a surprise. Its title/description only reveal on
   * unlock.
   */
  hidden?: boolean;
  test: (ctx: AchievementContext) => boolean;
}

/**
 * The canonical catalog. Adding an entry here is enough to have it graded on
 * tick AND rendered in the Achievements app — the two share this single list.
 */
export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_blood',
    title: 'First Blood',
    description: 'Completed your first hack.',
    test: (c) => c.totalHacks >= 1,
  },
  {
    id: 'first_contract',
    title: 'Paid Operator',
    description: 'First contract closed.',
    test: (c) => c.completedMissions >= 1,
  },
  {
    id: 'veteran',
    title: 'Veteran',
    description: '10 hacks logged.',
    test: (c) => c.totalHacks >= 10,
  },
  {
    id: 'first_50k',
    title: 'Liquid',
    description: '¢50,000 in the wallet.',
    test: (c) => c.credits >= 50000,
  },
  {
    id: 'respected',
    title: 'Respected',
    description: 'Reached rating 20.',
    test: (c) => c.rating >= 20,
  },
  {
    id: 'underground_elite',
    title: 'Underground Elite',
    description: 'Reached rating 50.',
    test: (c) => c.rating >= 50,
  },
  {
    id: 'ghosted',
    title: 'Ghosted',
    description: 'Escaped a trace after force-disconnect.',
    test: (c) => c.traceEscapes >= 1,
  },
  {
    id: 'cartographer',
    title: 'Cartographer',
    description: 'Five servers hacked.',
    test: (c) => c.hackedServers >= 5,
  },
  {
    id: 'helix_made',
    title: 'HELIX Made',
    description: 'Two contracts for HELIX cleared.',
    hidden: true,
    test: (c) => c.helixCleared >= 2,
  },
  {
    id: 'vance_made',
    title: 'VANCE Asset',
    description: 'Two contracts for VANCE cleared.',
    hidden: true,
    test: (c) => c.vanceCleared >= 2,
  },
  {
    id: 'shell_complete',
    title: 'Undocumented',
    description:
      'Found every response this shell was shipped with. Nobody wrote them down.',
    hidden: true,
    test: (c) => c.shellEggs >= SHELL_EGGS.length,
  },
];

/** Assemble the grading context from the live stores. */
export function buildAchievementContext(): AchievementContext {
  const player = usePlayerStore.getState();
  const game = useGameStore.getState();
  const network = useNetworkStore.getState();

  const factionCleared = (faction: 'helix' | 'vance') =>
    player.completedMissions.filter((id) => {
      const m = game.missions.find((mm) => mm.id === id);
      return m?.faction === faction;
    }).length;

  return {
    totalHacks: player.totalHacks,
    completedMissions: player.completedMissions.length,
    credits: game.credits,
    rating: player.rating,
    traceEscapes: player.totalTraceEscapes,
    hackedServers: network.servers.filter((s) => s.hacked).length,
    helixCleared: factionCleared('helix'),
    vanceCleared: factionCleared('vance'),
    shellEggs: useEggStore.getState().foundEggIds.length,
  };
}

/**
 * Called on tick from gameStore. Grades every catalog entry against live
 * state and pushes a toast the first time each is hit. `unlockAchievement`
 * is idempotent, so entries already unlocked (incl. after a save is loaded)
 * are silently skipped — no toast spam on load.
 */
export function checkAchievements() {
  const ui = useUIStore.getState();
  const ctx = buildAchievementContext();
  for (const def of ACHIEVEMENTS) {
    if (def.test(ctx)) {
      ui.unlockAchievement(def.id, def.title, def.description);
    }
  }
}
