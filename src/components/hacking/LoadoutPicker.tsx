import { useEffect, useMemo } from 'react';
import { usePlayerStore } from '../../store/playerStore';
import { useNetworkStore } from '../../store/networkStore';
import { LoadoutEngine } from '../../engine/LoadoutEngine';
import { RequirementsEngine } from '../../engine/RequirementsEngine';
import { BackdoorEngine } from '../../engine/BackdoorEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import type { WorldServer } from '../../types/network';
import type { SoftwareCategory } from '../../types/player';

// Front-door bypass tools — pointless when a live foothold skips proxies + auth.
const BYPASS: ReadonlySet<SoftwareCategory> = new Set([
  'proxy_bypass',
  'password_cracker',
]);

/**
 * Pre-connect loadout picker: pick which tools to bring within the gateway's
 * slot cap, against the archetype you just scouted (RECON sits directly above).
 * A budget bar, a one-click Auto default, clear over-budget feedback, and — when
 * a live foothold skips the front door — bypass tools flagged as not-needed.
 */
export function LoadoutPicker({ target }: { target: WorldServer }) {
  const software = usePlayerStore((s) => s.software);
  const hardware = usePlayerStore((s) => s.hardware);
  const pendingLoadout = usePlayerStore((s) => s.pendingLoadout);
  const setPendingLoadout = usePlayerStore((s) => s.setPendingLoadout);
  const defaultLoadout = usePlayerStore((s) => s.defaultLoadout);
  const currentTick = useNetworkStore((s) => s.currentTick);

  const skipBypass = BackdoorEngine.isLive(target.backdoor, currentTick);
  // One tool per category — the newest runnable version. Older copies are never
  // worth a slot: they cost the same one slot, and the session only ever reaches
  // for the newest loaded version of a category (playerStore.usableSoftware).
  const usableTools = useMemo(
    () => LoadoutEngine.bestRunnable(software, hardware),
    [software, hardware],
  );
  const supersededCount = useMemo(
    () =>
      software.filter(
        (sw) =>
          RequirementsEngine.canRun(sw, hardware) &&
          !usableTools.some((t) => t.id === sw.id),
      ).length,
    [software, hardware, usableTools],
  );
  const cap = LoadoutEngine.capFor(hardware);

  // A foothold-aware default kit: drop bypass tools when the front door is skipped.
  const autoKit = () => {
    const base = defaultLoadout();
    return skipBypass ? base.filter((l) => !BYPASS.has(l.category)) : base;
  };

  // Default the kit the first time the panel appears with none chosen — and fold
  // a kit saved before an upgrade onto the tools now on offer, so a superseded
  // pick can't sit in a hidden slot the player can no longer see or drop.
  useEffect(() => {
    if (pendingLoadout === null) {
      setPendingLoadout(autoKit());
      return;
    }
    const folded = LoadoutEngine.normalize(pendingLoadout, software, hardware);
    if (!LoadoutEngine.sameLoadout(folded, pendingLoadout)) {
      setPendingLoadout(folded);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLoadout, software, hardware]);

  if (usableTools.length === 0) return null;

  const selected = pendingLoadout ?? [];
  const slotsUsed = selected.length;
  const overBudget = slotsUsed > cap;
  const fillPct = Math.min(100, (slotsUsed / cap) * 100);

  const toggle = (id: string, category: SoftwareCategory) => {
    SoundEngine.uiClick();
    const has = selected.some((l) => l.toolId === id);
    setPendingLoadout(
      has
        ? selected.filter((l) => l.toolId !== id)
        : [...selected, { category, toolId: id }],
    );
  };

  return (
    <div className="text-[10px]">
      <div className="flex items-center justify-between">
        <span className="text-muted tracking-widest">
          LOADOUT{' '}
          <span className={overBudget ? 'text-danger' : 'text-accent'}>
            {slotsUsed}/{cap}
          </span>
          {overBudget && (
            <span className="text-danger">
              {' '}
              · over budget, drop {slotsUsed - cap}
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={() => {
            SoundEngine.uiClick();
            setPendingLoadout(autoKit());
          }}
          className="px-1.5 py-0.5 border border-border text-muted hover:border-accent hover:text-accent tracking-widest"
        >
          AUTO
        </button>
      </div>
      {/* Slot budget bar. */}
      <div className="h-1 mt-1 bg-background border border-border overflow-hidden">
        <div
          className={overBudget ? 'h-full bg-danger' : 'h-full bg-accent'}
          style={{ width: `${fillPct}%` }}
        />
      </div>
      {skipBypass && (
        <div className="text-[#e0a020] mt-1">
          ⌂ foothold live — front door skipped, bypass tools not needed
        </div>
      )}
      <div className="flex flex-wrap gap-1 mt-1">
        {usableTools.map((sw) => {
          const on = selected.some((l) => l.toolId === sw.id);
          const wasteful = skipBypass && BYPASS.has(sw.category);
          return (
            <button
              key={sw.id}
              type="button"
              onClick={() => toggle(sw.id, sw.category)}
              title={`${sw.category} · v${sw.version}${wasteful ? ' · not needed (foothold)' : ''}`}
              className={[
                'px-1.5 py-0.5 border tracking-wide',
                on
                  ? 'border-primary text-primary bg-primary/10'
                  : 'border-border text-muted hover:border-muted',
                wasteful ? 'opacity-50' : '',
              ].join(' ')}
            >
              {on ? '▣ ' : '□ '}
              {sw.name}
            </button>
          );
        })}
      </div>
      {supersededCount > 0 && (
        <div className="text-muted mt-1">
          {supersededCount} older {supersededCount === 1 ? 'build' : 'builds'} in
          storage — a kit only ever runs the newest of a tool
        </div>
      )}
    </div>
  );
}
