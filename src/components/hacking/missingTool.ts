import { usePlayerStore } from '../../store/playerStore';
import { RequirementsEngine } from '../../engine/RequirementsEngine';
import type { Software } from '../../types/player';

/**
 * What to print in a minigame's `tool:` slot when no tool of that category is
 * usable this session.
 *
 * It used to say "NONE — install X" unconditionally, which was wrong in the
 * commonest case there is: a fresh agent OWNS all four starting tools and a
 * 2-slot loadout only carries two of them, so the scrub phase of the very first
 * contract told the player to go and buy something already in their inventory.
 * There are three different reasons a slot can be empty and each has a
 * different fix, so each gets its own words.
 */
export function missingToolLabel(
  category: Software['category'],
  installName: string,
): string {
  const { software, hardware } = usePlayerStore.getState();
  const owned = software
    .filter((s) => s.category === category)
    .sort((a, b) => b.version - a.version);
  if (owned.length === 0) return `NONE — install ${installName}`;
  const runnable = owned.find((s) => RequirementsEngine.canRun(s, hardware));
  if (!runnable) return `${owned[0]!.name} CAN'T RUN — gateway hardware too weak`;
  return `${runnable.name} NOT LOADED — left out of this loadout`;
}
