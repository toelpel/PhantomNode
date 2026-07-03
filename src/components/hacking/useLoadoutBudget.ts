import { usePlayerStore } from '../../store/playerStore';
import { LoadoutEngine } from '../../engine/LoadoutEngine';

/**
 * Live slot budget for the current pending loadout — used to gate CONNECT on
 * both the desktop NetMap panel and the mobile RouteBar. Kept separate from the
 * LoadoutPicker component so the picker file stays component-only.
 */
export function useLoadoutBudget() {
  const hardware = usePlayerStore((s) => s.hardware);
  const pendingLoadout = usePlayerStore((s) => s.pendingLoadout);
  const cap = LoadoutEngine.capFor(hardware);
  const slotsUsed = (pendingLoadout ?? []).length;
  return { slotsUsed, cap, overBudget: slotsUsed > cap };
}
