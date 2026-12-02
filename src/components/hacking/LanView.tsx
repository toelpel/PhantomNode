import { useEffect, useMemo, useRef, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { useUIStore } from '../../store/uiStore';
import { usePlayerStore } from '../../store/playerStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { LanEngine } from '../../engine/LanEngine';
import {
  ADMIN_LABEL,
  LanAdminEngine,
  type LanAdmin,
} from '../../engine/LanAdminEngine';
import { disabledToolId } from '../../engine/Nemesis';
import type { LanGraph, LanNode, LanState, LanVerb } from '../../types/lan';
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
  // Respect a sentinel/GHOST_7 TOOL JAM: if the best LAN tool is sabotaged, drop
  // to the next-best (or none, which makes every verb louder).
  const lanTool = usePlayerStore((s) => {
    const ordered = s.usableSoftware('lan');
    const sabotaged = disabledToolId();
    return ordered.find((x) => x.id !== sabotaged) ?? ordered[0];
  });
  const toolVersion = lanTool?.version;
  const lanMastery = usePlayerStore((s) => s.mastery.lan_infil);
  // A clean run (no spikes) counts as a "perfect" completion for mastery.
  const cleanRef = useRef(true);
  // Last FORCE/SPOOF verb used — repeating the same one back-to-back is a tell
  // the sentinel reads, so alternating them is a real tactic (no-op off sentinel).
  const lastAttemptRef = useRef<LanVerb | null>(null);

  const target = session ? getServerById(session.targetServerId) : null;
  // Graph lives in state (not a memo) so a sentinel LOCK HARDEN can mutate one
  // lock mid-run. Seeded once from the stable target — the map never reshuffles.
  const [graph, setGraph] = useState<LanGraph | null>(() =>
    target ? LanEngine.graphFor(target, LAN_SEED) : null,
  );
  const [lan, setLan] = useState<LanState | null>(
    graph ? LanEngine.initialState(graph) : null,
  );

  // The sysadmin on the network with you. Lives beside the traversal state —
  // ephemeral and per-session, which is correct: sessions never restore.
  const [admin, setAdmin] = useState<LanAdmin | null>(
    graph ? LanAdminEngine.initial(graph, LAN_SEED) : null,
  );

  /**
   * Harden one lock, in BOTH places that hold the graph.
   *
   * `graph` drives the render; `lan.graph` is what `LanEngine.applyAction` reads
   * when it decides whether your verb was right. A previous version only called
   * `setGraph`, so a hardened lock was *drawn* but never *enforced* — the
   * sentinel's LOCK HARDEN countermeasure changed a label and nothing else.
   * Found while wiring the sysadmin's catch, which uses the same call and would
   * have delivered the same non-consequence.
   */
  const hardenGraph = (state: LanState) => {
    setGraph((g) => {
      if (!g) return g;
      const hardened = LanEngine.hardenOne(g, state);
      setLan((l) => (l ? { ...l, graph: hardened } : l));
      return hardened;
    });
  };

  // Apply each fired sentinel LOCK HARDEN exactly once (guarded by a nonce).
  const lockHardenNonce = session?.sentinel?.lockHardenNonce ?? 0;
  const hardenAppliedRef = useRef(0);
  useEffect(() => {
    if (lockHardenNonce > hardenAppliedRef.current && graph && lan) {
      hardenAppliedRef.current = lockHardenNonce;
      hardenGraph(lan);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockHardenNonce, graph, lan]);

  // Objective reached → drop an implant beat, then hand off to log-scrub, which
  // flows into the normal completion path on a clean disconnect.
  useEffect(() => {
    if (lan?.objectiveReached && target) {
      SoundEngine.missionComplete();
      // Hand-flown infiltration builds LAN mastery (perfect = a clean run).
      usePlayerStore
        .getState()
        .gainMastery('lan_infil', target.securityLevel, cleanRef.current);
      // Reaching the mainframe IS the deed for a lan_infil contract — mark
      // the objective so completeMissionFromHack credits it on the clean
      // disconnect. Without this, free-roam's `if (!c.objectiveDone) return;`
      // guard leaves even a legitimately-finished LAN contract un-completable.
      const s = useNetworkStore.getState().session;
      if (s && !s.objectiveDone) {
        useNetworkStore.setState({ session: { ...s, objectiveDone: true } });
      }
      const t = setTimeout(() => setPhase('cleaning'), 800);
      return () => clearTimeout(t);
    }
  }, [lan?.objectiveReached, setPhase, target]);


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

  const act = (verb: LanVerb, nodeId: string) => {
    const r = LanEngine.applyAction(
      lan,
      { verb, nodeId },
      { toolVersion, mastery: lanMastery },
    );
    if (!r.ok) return;
    // Feed the sentinel: a spike is a fumble; repeating the same break verb
    // (FORCE/SPOOF) back-to-back is a predictable pattern it locks onto.
    if (r.spiked) {
      useNetworkStore.getState().feedSentinel('fumble');
    } else if (verb === 'force' || verb === 'spoof') {
      if (lastAttemptRef.current === verb) {
        useNetworkStore.getState().feedSentinel('repeat');
      }
      lastAttemptRef.current = verb;
    }
    if (r.spiked) {
      cleanRef.current = false;
      SoundEngine.traceWarning();
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'WRONG APPROACH',
        body: 'That gate rejected it (wrong verb or a honeypot) — trace spiked.',
        ttl: 3500,
      });
    } else if (verb === 'scan') SoundEngine.scannerComplete();
    else if (verb === 'probe') SoundEngine.keyThock();
    else if (verb === 'spoof') SoundEngine.passwordChar();
    else SoundEngine.proxyCrunch();
    bumpTrace(r.traceCost);
    setLan(r.state);

    // Feed the sysadmin. `ok` here is "the action did what it was for" — a
    // rejected gate is a failed credential in somebody's log, which is exactly
    // the loud case. He hears the OUTCOME, not the verb.
    //
    // He then takes ONE step. On player actions, not on ticks: every move of his
    // is an answer to a move of yours (so the chase is readable), he can't run
    // away from a player who steps away from the keyboard, and it makes "one more
    // Probe versus one more step of his" the actual decision.
    setAdmin((a) => {
      if (!a) return a;
      const heard = LanAdminEngine.hear(a, verb, !r.spiked, nodeId, {
        toolVersion,
        mastery: lanMastery,
      });
      const moved = LanAdminEngine.step(heard, r.state.graph);
      // Your position is your frontier — the last node you took. That is the
      // honest analogue of Uplink's `sysAdminCurrentSystem` in a model where you
      // own a growing SET of nodes rather than standing on one.
      const pos = r.state.breached[r.state.breached.length - 1] ?? r.state.graph.entryId;
      if (!LanAdminEngine.catches(moved, pos)) return moved;

      // He has you. A trace spike and a door shut in front of you — then he
      // loses the thread (resolveCatch), so this is a chase and not a grinder.
      // Deliberately NOT fed to the sentinel: a trace spike plus a hardened lock
      // is already the consequence, and stacking a countermeasure on top would
      // punish one mistake three times.
      cleanRef.current = false;
      bumpTrace(LanAdminEngine.CAUGHT_TRACE_COST);
      hardenGraph(r.state);
      SoundEngine.traceWarning();
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'SYSADMIN FOUND YOU',
        body: `He walked onto your position — trace +${LanAdminEngine.CAUGHT_TRACE_COST}% and he has locked a gate ahead of you. He has lost you again; go quiet before he picks the trail back up.`,
        ttl: 6000,
      });
      return LanAdminEngine.resolveCatch(moved, pos);
    });
  };

  const nodeById = (id: string) => graph.nodes.find((n) => n.id === id)!;
  const discoveredNodes = ordered.filter((id) => lan.discovered.includes(id));
  const hiddenCount = graph.nodes.length - discoveredNodes.length;

  return (
    <HackOverlay
      title="INTERNAL LAN — INFILTRATION"
      subtitle={
        <>
          inside <span className="text-primary">{target.name}</span> · suite:{' '}
          <span className={lanTool ? 'text-accent' : 'text-danger'}>
            {lanTool ? lanTool.name : 'NONE — verbs cost more'}
          </span>{' '}
          · objective:{' '}
          <span className="text-accent">
            {lan.breached.includes(graph.objectiveId)
              ? 'REACHED'
              : 'find the mainframe'}
          </span>
          {lanMastery > 0 && (
            <span className="text-primary">
              {' '}
              · infiltration instinct {Math.round(lanMastery)}/100 (quieter verbs)
            </span>
          )}
        </>
      }
      footer={
        <div className="flex items-center justify-between text-[10px] mt-2 tracking-widest">
          <span className="text-muted">
            SCAN reveal · PROBE identify the lock · SPOOF (quiet) or FORCE (loud)
            — wrong verb / honeypot spikes the trace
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
      {/* The other person on this network. Hidden while he's asleep — the first
          loud action is the reveal, which is what makes Force a decision rather
          than a cost. Named in words, never colour alone. */}
      {admin && LanAdminEngine.isVisible(admin.state) && (
        <div
          className={[
            'flex items-center gap-2 flex-wrap border px-2 py-1 text-[10px] tracking-widest mt-2',
            admin.state === 'found_you'
              ? 'border-danger text-danger'
              : LanAdminEngine.isHunting(admin.state)
                ? 'border-danger/70 text-danger'
                : 'border-trace-warm/70 text-trace-warm',
          ].join(' ')}
        >
          <span className={admin.state === 'found_you' ? 'glitch' : undefined}>
            ◉ SYSADMIN {ADMIN_LABEL[admin.state]}
          </span>
          <span className="text-muted">
            at{' '}
            {lan.discovered.includes(admin.nodeId)
              ? (nodeById(admin.nodeId).kind === 'objective'
                  ? 'the mainframe'
                  : KIND_LABEL[nodeById(admin.nodeId).kind])
              : 'an unmapped node — scan to find him'}
          </span>
          {LanAdminEngine.isHunting(admin.state) && admin.bearingNodeId && (
            <span className="text-trace-warm">
              ◂ working toward{' '}
              {lan.discovered.includes(admin.bearingNodeId)
                ? KIND_LABEL[nodeById(admin.bearingNodeId).kind]
                : 'where he heard you'}
            </span>
          )}
          <span className="text-muted">
            {admin.state === 'curious'
              ? '· he heard something — go quiet and he loses interest'
              : LanAdminEngine.isHunting(admin.state)
                ? '· he is looking for you'
                : ''}
          </span>
        </div>
      )}

      <div className="flex items-center justify-center gap-2 my-6 flex-wrap">
        {discoveredNodes.map((id) => {
          const node = nodeById(id);
          const breached = lan.breached.includes(id);
          const probed = lan.probed.includes(id);
          const scannable = LanEngine.canScan(lan, id);
          const probeable = LanEngine.canProbe(lan, id);
          const attemptable = LanEngine.canAttempt(lan, id);
          const isObjective = id === graph.objectiveId;
          // He is only drawn on a node you've actually mapped — fog-of-war holds,
          // which gives SCAN a second job: find out where he is.
          const adminHere =
            !!admin && LanAdminEngine.isVisible(admin.state) && admin.nodeId === id;
          const lockLine = !probed
            ? '??? probe to identify'
            : node.honeypot
              ? '⚠ HONEYPOT'
              : node.lock === 'none'
                ? 'open'
                : node.lock === 'force'
                  ? '🔒 force-lock'
                  : '🔑 spoof-lock';
          return (
            <div
              key={id}
              className={[
                'w-32 border p-2 text-center relative',
                adminHere
                  ? 'border-danger'
                  : breached
                    ? 'border-primary bg-[#0a1a0f]'
                    : probed && node.honeypot
                      ? 'border-danger'
                      : isObjective && probed
                        ? 'border-danger'
                        : 'border-border',
              ].join(' ')}
            >
              {adminHere && (
                <div className="absolute -top-2 left-1/2 -translate-x-1/2 px-1 bg-surface border border-danger text-danger text-[8px] tracking-[0.2em] whitespace-nowrap">
                  ◉ SYSADMIN
                </div>
              )}
              <div
                className={[
                  'text-[10px] tracking-[0.3em]',
                  probed && node.honeypot
                    ? 'text-danger'
                    : isObjective && probed
                      ? 'text-danger'
                      : 'text-accent',
                ].join(' ')}
              >
                {probed ? KIND_LABEL[node.kind] : 'UNIDENTIFIED'}
              </div>
              <div className="text-[9px] text-muted mt-0.5">
                {breached ? '✓ owned' : lockLine}
              </div>
              <div className="flex items-center justify-center gap-1 mt-2 flex-wrap">
                {scannable && (
                  <Btn label="SCAN" onClick={() => act('scan', id)} />
                )}
                {probeable && (
                  <Btn label="PROBE" onClick={() => act('probe', id)} />
                )}
                {attemptable && (
                  <>
                    <Btn label="FORCE" danger onClick={() => act('force', id)} />
                    <Btn label="SPOOF" onClick={() => act('spoof', id)} />
                  </>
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

function Btn({
  label,
  onClick,
  danger,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'px-2 py-0.5 border text-[9px] tracking-widest',
        danger
          ? 'border-border text-muted hover:border-danger hover:text-danger'
          : 'border-border text-muted hover:border-accent hover:text-accent',
      ].join(' ')}
    >
      {label}
    </button>
  );
}
