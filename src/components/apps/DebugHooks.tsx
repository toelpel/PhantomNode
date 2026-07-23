import { useCheatStore } from '../../store/cheatStore';
import { CHEATS } from '../../data/cheats';
import { CheatEngine } from '../../engine/CheatEngine';
import type { CheatClass, CheatDef } from '../../types/cheat';
import { BarMeter } from '../ui/Meter';

/**
 * The previous owner's hook list — the second tab of the trophy case.
 *
 * Used hooks are revealed in full: the code, what it does, and where it came
 * from. Unused ones are redacted slots showing only their class, so a player
 * knows a money code exists somewhere without being told which word unlocks it.
 * The total is always visible, because knowing how far you have to go is what
 * makes a collection a collection.
 *
 * That redaction is the previous owner's stated preference, not a mechanic:
 * "Somebody handed me a list once and it ruined the whole thing for a year."
 *
 * The origin notes are the reason this screen exists. A player who recognises
 * none of these games should still find it worth reading.
 */

const CLASS_LABEL: Record<CheatClass, string> = {
  cosmetic: 'COSMETIC',
  comfort: 'COMFORT',
  god: 'GOD',
};

// `vance` is the token for #e0a020 — the amber this shell uses for the
// easter-egg register. Written as the token rather than the raw hex both
// because CLAUDE.md says so and because Tailwind will not emit an opacity
// variant of the arbitrary form: `text-[#e0a020]/60` generates nothing.
const CLASS_TONE: Record<CheatClass, string> = {
  cosmetic: 'text-muted',
  comfort: 'text-accent',
  god: 'text-vance',
};

// Dimmed variants for redacted rows, written out in full. Tailwind's JIT scans
// source text, so a runtime `${CLASS_TONE[c]}/60` produces a class that is
// never generated — the tint silently disappears and every class reads the
// same, which is precisely the signal this row exists to carry.
const CLASS_TONE_DIM: Record<CheatClass, string> = {
  cosmetic: 'text-muted/60',
  comfort: 'text-accent/60',
  god: 'text-vance/60',
};

/**
 * Redaction width, fixed for every hook.
 *
 * Deliberately NOT the code's own length. A block per character hands over how
 * long the word is, and "five letters, god class" next to a hint about a marine
 * is most of the way to the answer — in a feature whose whole premise is that
 * the board shows you only the doors you have already opened.
 */
const REDACTION = '█'.repeat(9);

const CLASS_COST: Record<CheatClass, string> = {
  cosmetic: 'free',
  comfort: 'marks the save ASSISTED',
  god: 'marks the save COMPROMISED',
};

function Revealed({ hook }: { hook: CheatDef }) {
  return (
    <div className="border border-primary bg-primary-ghost/20 elev-flat p-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-primary tracking-widest truncate">{hook.code}</span>
        <span className={`text-[9px] tracking-widest shrink-0 ${CLASS_TONE[hook.class]}`}>
          {CLASS_LABEL[hook.class]}
        </span>
      </div>
      <div className="text-[10px] text-text/90 leading-snug mt-1">
        {CheatEngine.effectSummary(hook.effect)}
      </div>
      <div className="text-[10px] text-muted/70 mt-1.5 tracking-wide">
        {hook.origin.game} · {hook.origin.year} · {hook.origin.studio}
      </div>
      <div className="text-[10px] text-muted leading-relaxed mt-1">
        {hook.origin.note}
      </div>
      <div className="text-[9px] text-muted/60 tracking-widest mt-1.5">
        {CLASS_COST[hook.class]}
      </div>
    </div>
  );
}

function Redacted({ hook }: { hook: CheatDef }) {
  return (
    <div
      className="border border-dashed border-border/60 bg-background p-2"
      title="Undiscovered. The board only shows the doors you have already opened."
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-muted/50 tracking-widest">{REDACTION}</span>
        <span className={`text-[9px] tracking-widest shrink-0 ${CLASS_TONE_DIM[hook.class]}`}>
          {CLASS_LABEL[hook.class]}
        </span>
      </div>
      <div className="text-[10px] text-muted/60 leading-snug mt-1">
        {CLASS_COST[hook.class]}
      </div>
      <div className="text-[9px] text-muted/40 tracking-widest mt-1.5">▪ UNDISCOVERED</div>
    </div>
  );
}

export function DebugHooks() {
  const usedIds = useCheatStore((s) => s.usedCodeIds);
  const used = new Set(usedIds);

  const found = CHEATS.filter((c) => used.has(c.id));
  const total = CHEATS.length;
  const pct = total === 0 ? 0 : Math.round((found.length / total) * 100);

  // Found hooks sort together, in the order they were discovered, so the
  // collection reads as a collection as it fills rather than as a catalogue
  // with holes punched in it.
  const ordered = [
    ...usedIds.map((id) => CHEATS.find((c) => c.id === id)).filter((c): c is CheatDef => !!c),
    ...CHEATS.filter((c) => !used.has(c.id)),
  ];

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-2 mb-3">
        <BarMeter
          fraction={total === 0 ? 0 : found.length / total}
          tone="primary"
          height={5}
          lit={found.length > 0}
        />
        <span className="type-micro text-muted tabular-nums flex-shrink-0 w-8 text-right">
          {pct}%
        </span>
      </div>

      <div className="flex-1 overflow-y-auto grid grid-cols-2 gap-2 pr-0.5">
        {ordered.map((hook) =>
          used.has(hook.id) ? (
            <Revealed key={hook.id} hook={hook} />
          ) : (
            <Redacted key={hook.id} hook={hook} />
          ),
        )}
      </div>

      <div className="border-t border-border pt-2 mt-2 text-[10px] text-muted tracking-widest">
        The board only shows the doors you have already opened. That was his preference.
      </div>
    </div>
  );
}
