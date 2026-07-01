import { useEffect, useMemo, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { LanEngine } from '../../engine/LanEngine';
import type { LanNode, LanState } from '../../types/lan';
import { HackOverlay } from './HackOverlay';

/** Stable seed so a target's internal LAN is consistent across attempts. */
const LAN_SEED = 'lan-v1';

const KIND_LABEL: Record<LanNode['kind'], string> = {
  entry: 'UPLINK',
  gate: 'GATE',
  objective: 'MAINFRAME',
  relay: 'RELAY',
  decoy: 'NODE',
};

/**
 * Internal-LAN infiltration view (S1). Renders as the access-phase variant for
 * LAN-flagged targets (like BankWash for bank_transfer). Traverse the fog-of-war
 * graph with Scan (reveal neighbours) and Force (break a gate) under the same
 * live trace. Reaching the objective advances to log-scrub → completion; bailing
 * drops the breached session (escalation, no completion).
 */
export function LanView() {
  const session = useNetworkStore((s) => s.session);
  const setPhase = useNetworkStore((s) => s.setPhase);
  const disconnect = useNetworkStore((s) => s.disconnect);
  const bumpTrace = useNetworkStore((s) => s.bumpTrace);

  const target = session ? getServerById(session.targetServerId) : null;
  const graph = useMemo(
    () => (target ? LanEngine.graphFor(target, LAN_SEED) : null),
    [target],
  );
  const [lan, setLan] = useState<LanState | null>(
    graph ? LanEngine.initialState(graph) : null,
  );

  // Objective reached → drop an implant beat, then hand off to log-scrub, which
  // flows into the normal completion path on a clean disconnect.
  useEffect(() => {
    if (lan?.objectiveReached) {
      SoundEngine.missionComplete();
      const t = setTimeout(() => setPhase('cleaning'), 800);
      return () => clearTimeout(t);
    }
  }, [lan?.objectiveReached, setPhase]);

  // BFS order from entry so the map reads left→right along the path.
  const ordered = useMemo(() => {
    if (!graph) return [];
    const seen = new Set([graph.entryId]);
    const out = [graph.entryId];
    const q = [graph.entryId];
    while (q.length) {
      const cur = q.shift()!;
      for (const nb of LanEngine.neighbours(graph, cur)) {
        if (!seen.has(nb)) {
          seen.add(nb);
          out.push(nb);
          q.push(nb);
        }
      }
    }
    return out;
  }, [graph]);

  if (!target || !graph || !lan) return null;

  const act = (verb: 'scan' | 'force', nodeId: string) => {
    const r = LanEngine.applyAction(lan, { verb, nodeId });
    if (!r.ok) return;
    if (verb === 'scan') SoundEngine.scannerComplete();
    else SoundEngine.proxyCrunch();
    bumpTrace(r.traceCost);
    setLan(r.state);
  };

  const nodeById = (id: string) => graph.nodes.find((n) => n.id === id)!;
  const discoveredNodes = ordered.filter((id) => lan.discovered.includes(id));
  const hiddenCount = graph.nodes.length - discoveredNodes.length;

  return (
    <HackOverlay
      title="INTERNAL LAN — INFILTRATION"
      subtitle={
        <>
          inside <span className="text-primary">{target.name}</span> ·{' '}
          objective:{' '}
          <span className="text-accent">
            {lan.breached.includes(graph.objectiveId)
              ? 'REACHED'
              : 'find the mainframe'}
          </span>
        </>
      }
      footer={
        <div className="flex items-center justify-between text-[10px] mt-2 tracking-widest">
          <span className="text-muted">
            SCAN = reveal neighbours (quiet) · FORCE = break a gate (loud) · trace
            keeps climbing
          </span>
          <button
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              disconnect(false);
            }}
            className="px-2 py-0.5 border border-danger text-danger hover:bg-danger hover:text-background text-[10px] tracking-widest"
          >
            ABORT (no payout)
          </button>
        </div>
      }
    >
      <div className="flex items-center justify-center gap-2 my-6 flex-wrap">
        {discoveredNodes.map((id) => {
          const node = nodeById(id);
          const breached = lan.breached.includes(id);
          const scannable = LanEngine.canScan(lan, id);
          const forceable = LanEngine.canForce(lan, id);
          const isObjective = id === graph.objectiveId;
          return (
            <div
              key={id}
              className={[
                'w-32 border p-2 text-center',
                breached
                  ? 'border-primary bg-[#0a1a0f]'
                  : isObjective
                    ? 'border-danger'
                    : 'border-border',
              ].join(' ')}
            >
              <div
                className={[
                  'text-[10px] tracking-[0.3em]',
                  isObjective ? 'text-danger' : 'text-accent',
                ].join(' ')}
              >
                {KIND_LABEL[node.kind]}
              </div>
              <div className="text-[9px] text-muted mt-0.5">
                {breached ? '✓ owned' : node.locked ? '🔒 locked' : 'open'}
              </div>
              <div className="flex items-center justify-center gap-1 mt-2">
                {scannable && (
                  <button
                    type="button"
                    onClick={() => act('scan', id)}
                    className="px-2 py-0.5 border border-border text-muted hover:border-accent hover:text-accent text-[9px] tracking-widest"
                  >
                    SCAN
                  </button>
                )}
                {forceable && (
                  <button
                    type="button"
                    onClick={() => act('force', id)}
                    className="px-2 py-0.5 border border-border text-muted hover:border-danger hover:text-danger text-[9px] tracking-widest"
                  >
                    FORCE
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {hiddenCount > 0 && (
          <div className="w-32 border border-dashed border-border p-2 text-center opacity-60">
            <div className="text-[10px] tracking-[0.3em] text-muted">???</div>
            <div className="text-[9px] text-muted mt-0.5">
              {hiddenCount} unmapped
            </div>
            <div className="text-[9px] text-muted mt-2 italic">scan to reveal</div>
          </div>
        )}
      </div>
    </HackOverlay>
  );
}
