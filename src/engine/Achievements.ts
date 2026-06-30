import { useGameStore } from '../store/gameStore';
import { useNetworkStore } from '../store/networkStore';
import { usePlayerStore } from '../store/playerStore';
import { useUIStore } from '../store/uiStore';

/**
 * Called on tick from gameStore. Checks player state against achievement
 * conditions and pushes a toast the first time each is hit.
 */
export function checkAchievements() {
  const player = usePlayerStore.getState();
  const game = useGameStore.getState();
  const network = useNetworkStore.getState();
  const ui = useUIStore.getState();

  if (player.totalHacks >= 1) {
    ui.unlockAchievement('first_blood', 'First Blood', 'Completed your first hack.');
  }
  if (player.completedMissions.length >= 1) {
    ui.unlockAchievement(
      'first_contract',
      'Paid Operator',
      'First contract closed.',
    );
  }
  if (player.totalHacks >= 10) {
    ui.unlockAchievement('veteran', 'Veteran', '10 hacks logged.');
  }
  if (game.credits >= 50000) {
    ui.unlockAchievement(
      'first_50k',
      'Liquid',
      '¢50,000 in the wallet.',
    );
  }
  if (player.rating >= 20) {
    ui.unlockAchievement('respected', 'Respected', 'Reached rating 20.');
  }
  if (player.rating >= 50) {
    ui.unlockAchievement(
      'underground_elite',
      'Underground Elite',
      'Reached rating 50.',
    );
  }
  if (player.totalTraceEscapes >= 1) {
    ui.unlockAchievement(
      'ghosted',
      'Ghosted',
      'Escaped a trace after force-disconnect.',
    );
  }
  if (network.servers.filter((s) => s.hacked).length >= 5) {
    ui.unlockAchievement(
      'cartographer',
      'Cartographer',
      'Five servers hacked.',
    );
  }
  // Hidden faction unlocks
  const helixComp = player.completedMissions.filter((id) => {
    const m = game.missions.find((mm) => mm.id === id);
    return m?.faction === 'helix';
  }).length;
  const vanceComp = player.completedMissions.filter((id) => {
    const m = game.missions.find((mm) => mm.id === id);
    return m?.faction === 'vance';
  }).length;
  if (helixComp >= 2) {
    ui.unlockAchievement(
      'helix_made',
      'HELIX Made',
      'Two contracts for HELIX cleared.',
    );
  }
  if (vanceComp >= 2) {
    ui.unlockAchievement(
      'vance_made',
      'VANCE Asset',
      'Two contracts for VANCE cleared.',
    );
  }
}
