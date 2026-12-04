import { useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore, RECORD_EDIT_TYPES } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { getServerById } from '../../data/servers';
import { MissionEngine } from '../../engine/MissionEngine';
import { MasteryEngine } from '../../engine/MasteryEngine';
import { LootForge } from '../../engine/LootForge';
import { ACTION_TRACE_COST, TraceEngine } from '../../engine/TraceEngine';
import { FileSystemEngine } from '../../engine/FileSystemEngine';
import { trackById } from '../../engine/MusicLibrary';
import { ShellEngine, type ShellLine } from '../../engine/ShellEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import { CardEngine } from '../../engine/CardEngine';
import { useShellCompletion } from '../../hooks/useShellCompletion';
import type { ServerFile } from '../../types/filesystem';
import type { StolenAsset } from '../../types/loot';
import { HackOverlay } from './HackOverlay';
import { AutopilotButton } from './AutopilotButton';
import { ServerSigil } from '../ui/Sigil';
import { useUIStore } from '../../store/uiStore';
import { SECTOR_META, SECTOR_SIDE_CHANNELS } from '../../types/sector';
import { SideChannelEngine } from '../../engine/SideChannelEngine';
import { LaunderEngine } from '../../engine/LaunderEngine';
import { ScreenGraph, type ScreenId } from '../../engine/ScreenGraph';
import { MonitorEngine, MONITOR_CATCH_TRACE } from '../../engine/MonitorEngine';
import { ExfilEngine } from '../../engine/ExfilEngine';
import { SecurityResponse, type RefusalKind } from '../../engine/SecurityResponse';
import { CpuPoolEngine } from '../../engine/CpuPoolEngine';
import { RequirementsEngine } from '../../engine/RequirementsEngine';
import {
  ownerIdentityFor,
  getPopulation,
  telecomSubjectForHost,
} from '../../engine/IdentityEngine';
import type { MissionType } from '../../types/game';

const ALL_ACTIONS: Array<{ type: MissionType; label: string }> = [
  { type: 'steal_file', label: 'COPY FILE' },
  { type: 'delete_record', label: 'DELETE RECORD' },
  { type: 'plant_evidence', label: 'PLANT DATA' },
  { type: 'bank_transfer', label: 'TRANSFER FUNDS' },
  { type: 'sabotage', label: 'SABOTAGE' },
  { type: 'trace_hacker', label: 'TRACE SOURCE' },
];

/**
 * Verbs that operate on a *specific record* — the contract names one, and the
 * player must identify it (peek/cat) among decoys. Sabotage is deliberately
 * whole-server (you crash a service, not a record), so it stays a verb button.
 */
const RECORD_TARGETED = new Set<MissionType>([
  'steal_file',
  'delete_record',
  'plant_evidence',
  'trace_hacker',
  'bank_transfer',
]);

/** Per-verb action label shown on each record row. */
const VERB_ROW_LABEL: Record<MissionType, string> = {
  steal_file: '↓ copy',
  delete_record: 'delete',
  plant_evidence: 'plant',
  trace_hacker: 'trace',
  bank_transfer: 'drain',
  sabotage: 'sabotage',
  // Phishing is resolved in the social-engineering overlay, never here.
  phish: 'phish',
  // LAN infiltration is resolved in the LanView overlay, never here.
  lan_infil: 'infiltrate',
  // trace_transfer reads the account's transfers — the record grab happens via
  // the normal file path, never a dedicated verb here.
  trace_transfer: '↓ copy',
  // Record-edit verbs resolve via a confirm on the registry host, not a row verb.
  clear_record: 'clear',
  boost_transcript: 'edit',
  mark_deceased: 'flag',
  resurrect: 'restore',
  frame_user: 'frame',
};

/** How the contract-target banner phrases the objective. */
const VERB_PHRASE: Record<MissionType, string> = {
  steal_file: 'copy the record on',
  delete_record: 'delete the record on',
  plant_evidence: 'plant evidence on',
  trace_hacker: 'trace the handle behind',
  bank_transfer: 'drain the account of',
  sabotage: 'sabotage',
  phish: 'phish',
  lan_infil: 'infiltrate',
  trace_transfer: 'trace the transfer through',
  clear_record: 'clear the record on',
  boost_transcript: 'edit the transcript on',
  mark_deceased: 'flag the identity on',
  resurrect: 'restore the identity on',
  frame_user: 'frame the subject via',
};

/** Immediate verbs complete in-terminal (no mail delivery), so a wrong record
 * must be caught at click time. Deliverables are validated at delivery instead. */
const IMMEDIATE_VERBS = new Set<MissionType>(['delete_record', 'bank_transfer']);

/** A file transfer in progress — bandwidth-gated exfil (#156). `run` is the
 * delivery it completes into; bailing before `progress` reaches `totalTicks`
 * loses it (that's the gamble). `weight` is its share of the CPU priority pool
 * (#221): progress advances by `budget × priority` each tick, so rushing one
 * transfer starves the others. */
interface InFlightExfil {
  id: string;
  label: string;
  sizeKb: number;
  totalTicks: number;
  progress: number;
  weight: number;
  run: () => void;
}

/** Compact KB / MB / GB label for a file size. */
function fmtSize(kb: number): string {
  if (kb >= 1_000_000) return `${(kb / 1_000_000).toFixed(1)} GB`;
  if (kb >= 1000) return `${(kb / 1000).toFixed(1)} MB`;
  return `${kb} KB`;
}

export function AccessTerminal() {
  const session = useNetworkStore((s) => s.session);
  const setPhase = useNetworkStore((s) => s.setPhase);
  const activeMission = useGameStore((s) => s.activeMission);

  const target = session ? getServerById(session.targetServerId) : null;
  const requiredAction = activeMission
    ? MissionEngine.getRequiredAction(activeMission.type)
    : null;
  const isRightTarget = activeMission?.targetServerId === target?.id;

  // Lock the visible action set per-session so re-renders don't reshuffle the
  // buttons under the player's cursor. Keyed by sessionId so a fresh hack
  // generates a fresh set.
  const visibleActions = useMemo(() => {
    const base =
      activeMission && isRightTarget
        ? ALL_ACTIONS.filter((a) =>
            // Deliberately impure: memoised per session so the draw happens once.
            // oxlint-disable-next-line react/purity
            a.type === activeMission.type ? true : Math.random() < 0.5,
          ).slice(0, 4)
        : ALL_ACTIONS.slice(0, 4);
    if (requiredAction && !base.some((a) => a.label === requiredAction)) {
      base[0] = ALL_ACTIONS.find((a) => a.label === requiredAction)!;
    }
    return base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, requiredAction, isRightTarget]);

  const mastery = usePlayerStore((s) => s.mastery.access_terminal);
  const eligibility = useMemo(
    () =>
      MasteryEngine.canAutopilot({
        category: 'access_terminal',
        mastery,
        targetSecurity: target?.securityLevel ?? 1,
      }),
    [mastery, target?.securityLevel],
  );
  const wrongActionsRef = useRef(0);
  const autopilotRef = useRef(false);
  const masteryGrantedRef = useRef(false);
  // Screen-graph navigation: a hacked host is a small graph of screens (#157).
  const [screen, setScreen] = useState<ScreenId>(() => ScreenGraph.defaultScreen());
  const discoveredServerIds = useNetworkStore((s) => s.discoveredServerIds);
  const discoverServer = useNetworkStore((s) => s.discoverServer);
  // Live tick, so the rotating monitor indicator re-renders as the beam sweeps.
  const currentTick = useNetworkStore((s) => s.currentTick);
  // Gateway hardware — the CPU capacity feeds the priority-pool budget (#221).
  const hardware = usePlayerStore((s) => s.hardware);
  // Bandwidth-gated exfil (#156): pulling a file is a durational transfer, not
  // an instant spike. The transfers live in a ref (source of truth) advanced
  // once per tick; every change publishes a snapshot into `exfils` state, which
  // is what the render reads — reading the ref during render would only show
  // progress by the accident of some other re-render. Bailing (the
  // overlay unmounts) drops any in-flight transfer — the loot never lands.
  const exfilsRef = useRef<InFlightExfil[]>([]);
  const exfilSeq = useRef(0);
  const prevTickRef = useRef(currentTick);
  const [exfils, setExfils] = useState<InFlightExfil[]>([]);
  // The clean-exit button is the biggest target on the panel, and leaving drops
  // every transfer still on the wire. Found by playing the first contract with
  // real input: copy the right record, click SCRUB & DISCONNECT a second later,
  // and the job silently ends without its file — no warning, no payout, nothing
  // saying why. So the first click with a transfer in flight only ARMS the exit.
  const [leaveArmed, setLeaveArmed] = useState(false);
  useEffect(() => {
    // Advance exactly once per tick — the guard also absorbs StrictMode's
    // double effect-invoke so a transfer can't jump two ticks or double-bill.
    if (prevTickRef.current === currentTick) return;
    prevTickRef.current = currentTick;
    const list = exfilsRef.current;
    if (list.length === 0) return;
    // Every active transfer accrues trace this tick — that's the climbing cost
    // of being on the wire (the old instant download spike, spread over time).
    // A starved transfer sits on the wire longer, so it naturally costs more.
    useNetworkStore.getState().bumpTrace(list.length * ExfilEngine.tracePerTick());
    // The CPU priority pool (#221): one budget from the gateway's CPU, split by
    // each transfer's weight. progress += budget × priority — rush one and the
    // rest crawl. Additive to the loadout cap; total throughput = the budget.
    const cpuCap = RequirementsEngine.capacity(
      usePlayerStore.getState().hardware,
    ).cpu;
    const budget = CpuPoolEngine.budgetFor(cpuCap);
    const rates = CpuPoolEngine.rates(list.map((e) => e.weight), budget);
    const done: InFlightExfil[] = [];
    const next: InFlightExfil[] = [];
    list.forEach((e, i) => {
      const progress = e.progress + rates[i];
      if (progress >= e.totalTicks) done.push(e);
      else next.push({ ...e, progress });
    });
    exfilsRef.current = next;
    done.forEach((e) => e.run());
    setExfils(exfilsRef.current);
  }, [currentTick]);
  const [peeked, setPeeked] = useState<Set<string>>(() => new Set());
  // Files the player has ever opened this session (peek is a toggle, so the
  // open-set alone forgets — this remembers so a read record stays marked).
  const [seenPeeks, setSeenPeeks] = useState<Set<string>>(() => new Set());
  // Whole-server verb buttons already fired this session (sabotage / delete /
  // plant / drain in freelance mode) — grey them once done.
  const [actedVerbs, setActedVerbs] = useState<Set<string>>(() => new Set());
  // Records already acted on persist via the one-time-payday ledger, so a row
  // stays greyed even across a foothold reconnect (re-grabbing = flooded anyway).
  const exfiltrated = usePlayerStore((s) => s.exfiltratedFiles);
  // A file answer from a Cold Approach (the `file` door): held offline intel
  // that names the record so you skip reading every file under the live trace.
  // Read once, consumed when the contracted deed lands; a bailed hack keeps it.
  const [fileIntel] = useState(() => {
    const t = session ? getServerById(session.targetServerId) : null;
    if (!t) return false;
    return (
      usePlayerStore
        .getState()
        .coldPayoutFor(t.id, useNetworkStore.getState().currentTick)?.kind === 'file'
    );
  });
  const fileIntelConsumedRef = useRef(false);

  if (!target) return null;

  // Rotating in-connection monitor (#155): the beam sweeps this host's screens,
  // one at a time. Acting on the screen under its active dwell RIGHT NOW spikes
  // the trace — so watch the beam, wait for it to rotate off, then act.
  const screens = ScreenGraph.screensFor(target);
  const elapsedTicks = currentTick - (session?.startedAtTick ?? currentTick);
  const monitorView = MonitorEngine.viewAt(elapsedTicks, screens.length);
  const watchedScreen = screens[monitorView.index];
  const onWatchedScreen = watchedScreen?.id === screen;

  // Has this record already been copied/deleted/traced/planted/drained?
  const rowActed = (name: string) =>
    exfiltrated.includes(`${target.id}:${name}`);

  // Real, deterministic file table for this box (see FileSystemEngine). What
  // the player sees listed is exactly what they can `cat` and download.
  const files = FileSystemEngine.filesFor(target);
  // A record-targeted contract on this exact host wants ONE specific record,
  // identified by its "subject of record" (only visible when you cat/peek).
  const recordTargeted =
    !!activeMission && isRightTarget && RECORD_TARGETED.has(activeMission.type);
  const wantedFile = recordTargeted
    ? FileSystemEngine.targetFileFor(target, activeMission!.id)
    : undefined;
  const hasFileIntel = fileIntel && recordTargeted && !!wantedFile;
  const rowVerb = recordTargeted
    ? VERB_ROW_LABEL[activeMission!.type]
    : '↓ download';
  const immediateVerb = !!activeMission && IMMEDIATE_VERBS.has(activeMission.type);
  // Record-edit verbs resolve with a single confirm on the correct registry
  // host — the contract already names the subject, so there's no record to hunt.
  const isRecordEdit =
    !!activeMission && isRightTarget && RECORD_EDIT_TYPES.has(activeMission.type);
  // frame_user's conviction key: a confirm on the Criminal DB (a different host
  // than the crime scene the contract targets).
  const isFramePlant =
    activeMission?.type === 'frame_user' &&
    !!activeMission.frameTarget &&
    target?.id === 'db-criminal';
  // Reading an identity record remembers it in Captured Intel — the honest
  // "what I've seen" semantic. Idempotent, so a second peek is a no-op.
  const captureIfRecord = (file: ServerFile) => {
    if (file.identityId && file.recordKind) {
      usePlayerStore
        .getState()
        .captureRecord(
          file.identityId,
          file.recordKind,
          target.id,
          useGameStore.getState().clock.tick,
        );
    }
  };

  const togglePeek = (name: string) => {
    SoundEngine.keyThock?.();
    const opening = !peeked.has(name);
    if (opening) {
      const file = files.find((f) => f.name === name);
      if (file) captureIfRecord(file);
    }
    setSeenPeeks((prev) => (prev.has(name) ? prev : new Set(prev).add(name)));
    setPeeked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };
  // Copying a file is the steal_file action; keep it out of the verb buttons —
  // the file rows are its affordance.
  const buttonActions = visibleActions.filter((a) => a.type !== 'steal_file');
  const path = `/data/${target.type === 'bank' ? 'finance' : 'personnel'}`;

  // Delegates rather than re-implements: the store's `bumpTrace` is the single
  // chokepoint every trace penalty is supposed to pass through, and anything
  // writing `traceProgress` directly silently opts out of what that chokepoint
  // enforces (currently the debug-hook immunity window).
  const bumpTrace = (amount: number) => {
    useNetworkStore.getState().bumpTrace(amount);
  };

  // Security talks back (#157): a refused action names the defence that caught
  // it instead of failing silently. Counts the fumble + spikes the trace as the
  // old silent paths did, then says who noticed.
  const refuse = (kind: RefusalKind, extra?: string) => {
    wrongActionsRef.current += 1;
    bumpTrace(8);
    const { defence, message } = SecurityResponse.forRefusal(target, kind);
    useUIStore.getState().pushToast({
      kind: 'warning',
      title: `${defence} — ACCESS DENIED`,
      body: `${message}. +8% trace.${extra ? ` ${extra}` : ''}`,
      ttl: 4000,
    });
  };

  // Flag the session's objective as done the moment the contracted deed lands,
  // so completion no longer hinges on *how* the player leaves (free-roam).
  const markObjectiveDone = () => {
    const s = useNetworkStore.getState().session;
    if (s && !s.objectiveDone) {
      useNetworkStore.setState({ session: { ...s, objectiveDone: true } });
    }
    // Spend the file answer once the contracted deed actually lands — a bailed
    // hack keeps it, like the proxy foldout and the auth credential.
    if (fileIntel && target && !fileIntelConsumedRef.current) {
      fileIntelConsumedRef.current = true;
      usePlayerStore.getState().consumeColdPayout(target.id);
    }
  };

  // Start a bandwidth-gated transfer (#156): a file leaves the box over time,
  // the trace climbing the whole way (see the per-tick effect). `run` is the
  // delivery it lands into. Bail before it finishes and the loot never arrives.
  const beginExfil = (sizeKb: number, label: string, run: () => void) => {
    const modem = usePlayerStore.getState().hardware.modemSpeed;
    const totalTicks = ExfilEngine.durationTicks(sizeKb, modem);
    exfilsRef.current = [
      ...exfilsRef.current,
      { id: `x${exfilSeq.current++}`, label, sizeKb, totalTicks, progress: 0, weight: 1, run },
    ];
    useUIStore.getState().pushToast({
      kind: 'info',
      title: 'PULLING OVER THE WIRE',
      body: `${label} · ${fmtSize(sizeKb)} · ~${totalTicks}t — trace climbing, don't bail before it lands.`,
      ttl: 3000,
    });
    setExfils(exfilsRef.current);
  };

  // Reallocate a transfer's share of the CPU pool (#221). Live — the next tick
  // advances every transfer by its new priority.
  const setExfilWeight = (id: string, weight: number) => {
    exfilsRef.current = exfilsRef.current.map((x) =>
      x.id === id ? { ...x, weight } : x,
    );
    setExfils(exfilsRef.current);
  };

  const deliverAsset = (
    asset: StolenAsset,
    opts: { skipDownloadSpike?: boolean } = {},
  ) => {
    usePlayerStore.getState().addAsset(asset);
    // A noisy op pings the trace: writing to the box (delete / plant / drain /
    // trace) is an instant `deed` spike. Copying data is a `download`, which is
    // now a durational transfer whose trace accrues over its ticks — so when a
    // completed transfer calls in here we skip the spike (already paid). A deed
    // is a deed and stays full instant price.
    if (asset.kind === 'file') {
      if (!opts.skipDownloadSpike) {
        bumpTrace(
          ACTION_TRACE_COST.download *
            TraceEngine.modemTransferFactor(
              usePlayerStore.getState().hardware.modemSpeed,
            ),
        );
      }
    } else {
      bumpTrace(ACTION_TRACE_COST.deed);
    }
    // The rotating monitor: if the beam is dwelling on the screen you just acted
    // on, you were caught in the open — an extra spike on top of the action cost.
    // Read the tick live so the catch reflects the moment of the click, not the
    // last render. Independent of the Sentinel by construction.
    const liveElapsed =
      useNetworkStore.getState().currentTick - (session?.startedAtTick ?? 0);
    const screenIndex = screens.findIndex((sc) => sc.id === screen);
    if (screenIndex >= 0 && MonitorEngine.catches(liveElapsed, screenIndex, screens.length)) {
      bumpTrace(MONITOR_CATCH_TRACE);
      SoundEngine.traceWarning();
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'MONITOR CAUGHT YOU',
        body: `${target.name}'s monitor was watching ${watchedScreen?.label} — trace +${MONITOR_CATCH_TRACE}%. Time your moves for when the beam rotates off.`,
        ttl: 4500,
      });
    }
    const isObjective =
      !!activeMission && isRightTarget && asset.forMissionId === activeMission.id;
    if (isObjective) markObjectiveDone();
    const deliverableForMission =
      activeMission &&
      isRightTarget &&
      asset.forMissionId === activeMission.id &&
      (activeMission.type === 'steal_file' ||
        activeMission.type === 'trace_hacker' ||
        activeMission.type === 'plant_evidence');
    // Deliverables: the deed is done and the loot is in the vault, so register
    // the payload request NOW. The [AWAITING PAYLOAD] reply mail then exists
    // however the player leaves the session — clean disconnect OR a bail via the
    // ⏻ DISCONNECT button — so a deliverable contract can never dead-end.
    if (deliverableForMission) {
      useGameStore.getState().requestDelivery(activeMission.id);
    }
    useUIStore.getState().pushToast({
      kind: asset.flooded ? 'warning' : 'success',
      title: asset.flooded ? 'MARKET FLOODED' : 'ASSET ACQUIRED',
      body: asset.flooded
        ? `${asset.filename} — the broker already has this leak. Worthless now.`
        : deliverableForMission
          ? `${asset.filename} → vault. Reply to ${activeMission.employer}'s mail with it attached to get paid.`
          : `${asset.filename} → vault (resale ¢${asset.saleValue.toLocaleString()}) · still inside — keep looting or disconnect`,
      ttl: 4500,
    });
    // Mastery once per session (the first deed), not per grab — otherwise a
    // free-roam looting spree would farm it. Autopilot never earns it.
    if (!autopilotRef.current && !masteryGrantedRef.current) {
      masteryGrantedRef.current = true;
      usePlayerStore
        .getState()
        .gainMastery(
          'access_terminal',
          target.securityLevel,
          wrongActionsRef.current === 0,
        );
    }
    // NO auto-disconnect. Free-roam: the player stays inside and decides when to
    // leave — the SCRUB & DISCONNECT button, the top ⏻ DISCONNECT, or `disconnect`.
  };

  // Forge from a chosen file, applying the one-time-payday rule: a file already
  // exfiltrated from this host floods the broker market (worthless) on re-grab.
  // Interactive grabs go over the wire (durational, #156); autopilot delivers
  // instantly (`instant`) because it one-shots and advances to log-scrub, so a
  // transfer left running would be abandoned.
  const forgeAndDeliver = (
    file: ServerFile,
    missionType: MissionType | null,
    missionId: string | null,
    opts: { instant?: boolean } = {},
  ) => {
    const player = usePlayerStore.getState();
    const flooded = player.hasExfiltrated(target.id, file.name);
    const tick = useGameStore.getState().clock.tick;
    const asset = LootForge.fromFile({
      server: target,
      file,
      tick,
      missionType,
      missionId,
      flooded,
    });
    // Mark exactly when the deed lands, never up-front. An orphaned
    // beginExfil (player disconnects mid-transfer) used to burn the record
    // as `exfiltratedFiles` while `deliverAsset` never fired — the row
    // showed "✓ done" and the mission's objectiveDone stayed false, leaving
    // it un-completable AND un-repeatable (the button greyed on reconnect).
    const markThenDeliver = (deliveryOpts: { skipDownloadSpike?: boolean } = {}) => {
      if (!flooded) player.recordExfiltration(target.id, file.name);
      deliverAsset(asset, deliveryOpts);
    };
    if (opts.instant) {
      markThenDeliver();
      return;
    }
    beginExfil(file.sizeKb, asset.filename, () =>
      markThenDeliver({ skipDownloadSpike: true }),
    );
  };

  const handleAction = (label: string) => {
    SoundEngine.uiClick();
    if (requiredAction && label !== requiredAction) {
      refuse('wrong-action', `${target.name} wanted ${requiredAction}.`);
      return;
    }
    // Forge loot for the vault (non-file actions: delete / transfer / …).
    const matchedMissionType =
      visibleActions.find((a) => a.label === label)?.type ?? null;
    const tick = useGameStore.getState().clock.tick;
    const asset = LootForge.forge({
      server: target,
      missionType: activeMission?.type ?? matchedMissionType,
      tick,
      missionId: activeMission?.id ?? null,
    });
    deliverAsset(asset);
    // Grey the button — the deed's done, re-firing it is just free trace.
    setActedVerbs((prev) => new Set(prev).add(label));
  };

  /**
   * Pull a demoscene release off the box.
   *
   * Never touches `LootForge`, the Vault, or `exfiltratedFiles` — a track can
   * therefore never be sold, delivered, flooded, or counted as a payload. It
   * still rides the wire like any file (durational exfil, #156): under the
   * hybrid trace model browsing is cheap and *taking* costs, and a collectible
   * is no exception. Re-grabbing one you own lands as a harmless no-op — but you
   * still spent the transfer, so "bandwidth spent for nothing" is now literal.
   */
  const grabTrack = (file: ServerFile, opts: { instant?: boolean } = {}) => {
    const trackId = file.trackId!;
    const title = trackById(trackId)?.title ?? file.name;
    const deliver = () => {
      const player = usePlayerStore.getState();
      const fresh = player.unlockTrack(trackId);
      const track = trackById(trackId);
      if (!fresh) {
        useUIStore.getState().pushToast({
          kind: 'info',
          title: 'ALREADY IN THE COLLECTION',
          body: `${track?.title ?? title} — you have this one. Bandwidth spent for nothing.`,
          ttl: 3500,
        });
        return;
      }
      SoundEngine.creditGain();
      const hasCard = player.hardware.soundcard > 0;
      useUIStore.getState().pushToast({
        kind: 'success',
        title: `RELEASE ACQUIRED · ${track?.title ?? title}`,
        body: hasCard
          ? `${track?.artist ?? 'unknown'} / ${track?.group ?? '???'} — it's in tracker.exe.`
          : `${track?.artist ?? 'unknown'} / ${track?.group ?? '???'} — but this gateway has no sound card to play it on.`,
        ttl: 6500,
      });
    };
    if (opts.instant) {
      bumpTrace(
        ACTION_TRACE_COST.download *
          TraceEngine.modemTransferFactor(usePlayerStore.getState().hardware.modemSpeed),
      );
      deliver();
      return;
    }
    beginExfil(file.sizeKb, title, deliver);
  };

  /**
   * A staff code card → a `code_card` Vault asset. Branches out before LootForge
   * exactly as a track and a dump do: it is a key you carry, not this contract's
   * deed, so it never touches the contract, `exfiltratedFiles` or the flooded
   * rule. Deliberately NOT a credential — it does not pre-solve anything and it
   * does not rotate; it works while you hold it. Re-grabbing one you already hold
   * is a harmless no-op.
   */
  const grabCard = (file: ServerFile, opts: { instant?: boolean } = {}) => {
    const ownerId = file.cardIdentityId!;
    const deliver = () => {
      const player = usePlayerStore.getState();
      const held = player.vault.find(
        (a) => a.kind === 'code_card' && a.identityId === ownerId && !a.used,
      );
      const coverage = file.cardCoverage ?? 0;
      if (held && (held.cardCoverage ?? 0) >= coverage) {
        useUIStore.getState().pushToast({
          kind: 'info',
          title: 'ALREADY IN THE VAULT',
          body: `You already hold at least this much of ${file.cardOwnerName}'s card.`,
          ttl: 3500,
        });
        return;
      }
      const now = useGameStore.getState().clock.tick;
      player.addAsset({
        id: `card-${ownerId}-${now}`,
        kind: 'code_card',
        filename: file.name,
        sourceServerId: target.id,
        sourceServerName: target.name,
        acquiredTick: now,
        contents: file.contents,
        saleValue: 0,
        sold: false,
        fromMissionType: null,
        identityId: ownerId,
        cardOwnerName: file.cardOwnerName,
        cardCoverage: coverage,
      });
      SoundEngine.creditGain();
      useUIStore.getState().pushToast({
        kind: 'success',
        title: 'CODE CARD LIFTED',
        body: `${file.cardOwnerName}'s authentication card, ${CardEngine.coveragePct(coverage)}% legible. A host that asks for a cell will get one — as long as you cover the cell it asks for.`,
        ttl: 7000,
      });
    };
    if (opts.instant) {
      deliver();
      return;
    }
    beginExfil(file.sizeKb, `${file.cardOwnerName} · code card`, deliver);
  };

  /**
   * A leaked full-disk dump → a `cold_dump` Vault asset. Never touches the
   * contract, `exfiltratedFiles` or the flooded-resale rule; it is recon on
   * another host, held until you choose to apply it (from the Vault). A full
   * image is heavy, so its transfer is the longest gamble of all (#156);
   * re-grabbing one you already hold lands as a harmless no-op.
   */
  const grabDump = (file: ServerFile, opts: { instant?: boolean } = {}) => {
    const dumpId = file.dumpServerId!;
    const deliver = () => {
      const player = usePlayerStore.getState();
      if (
        player.vault.some(
          (a) => a.kind === 'cold_dump' && a.dumpServerId === dumpId && !a.used,
        )
      ) {
        useUIStore.getState().pushToast({
          kind: 'info',
          title: 'ALREADY IN THE VAULT',
          body: `You already hold a dump of that host. Bandwidth spent for nothing.`,
          ttl: 3500,
        });
        return;
      }
      const dumpName = getServerById(dumpId)?.name ?? dumpId;
      const now = useGameStore.getState().clock.tick;
      player.addAsset({
        id: `dump-${dumpId}-${now}`,
        kind: 'cold_dump',
        filename: file.name,
        sourceServerId: target.id,
        sourceServerName: target.name,
        acquiredTick: now,
        contents: file.contents,
        saleValue: 0,
        sold: false,
        fromMissionType: null,
        dumpServerId: dumpId,
        dumpServerName: dumpName,
      });
      SoundEngine.creditGain();
      useUIStore.getState().pushToast({
        kind: 'success',
        title: 'FULL-DISK DUMP ACQUIRED',
        body: `A complete image of ${dumpName} — apply it from the Vault for full cold-approach recon, no reconstruction gaps.`,
        ttl: 6500,
      });
    };
    if (opts.instant) {
      bumpTrace(
        ACTION_TRACE_COST.download *
          TraceEngine.modemTransferFactor(usePlayerStore.getState().hardware.modemSpeed),
      );
      deliver();
      return;
    }
    beginExfil(file.sizeKb, file.name, deliver);
  };

  // Download a *specific* chosen file — solves the "always a random file"
  // problem: the asset is forged straight from the file the player picked.
  const grabFile = (file: ServerFile, opts: { instant?: boolean } = {}) => {
    SoundEngine.uiClick();
    // Stealing a record reads it too — remember it in Captured Intel.
    captureIfRecord(file);
    // A music release branches out BEFORE the verb check. It is not the
    // contracted deed and never counts as a wrong one — it is a thing you
    // took because you wanted it, which is the whole point of it existing.
    if (file.isTrack && file.trackId) {
      grabTrack(file, opts);
      return;
    }
    // A leaked full-disk dump branches out the same way: it's recon on another
    // host, not this contract's deed. It goes to the Vault as a cold_dump asset
    // to be applied later, and rides the wire like any big image (#156).
    if (file.isColdDump && file.dumpServerId) {
      grabDump(file, opts);
      return;
    }
    // A code card branches out for the same reason: a key you carry, not a
    // document a client wants.
    if (file.isCodeCard && file.cardIdentityId) {
      grabCard(file, opts);
      return;
    }
    // Copying a file == the COPY FILE verb. If the contract wants something
    // else, this counts as a wrong action.
    if (requiredAction && requiredAction !== 'COPY FILE') {
      refuse('wrong-action', `${target.name} wanted ${requiredAction}.`);
      return;
    }
    forgeAndDeliver(
      file,
      activeMission?.type ?? 'steal_file',
      activeMission?.id ?? null,
      opts,
    );
  };

  // Apply the contract verb to a chosen record. Immediate verbs (delete/drain)
  // validate the record now; deliverables (copy/trace/plant) go to the vault and
  // are validated at mail-delivery, so a wrong pick isn't spoiled here.
  //
  // Immediate verbs are instant by design: `delete_record` and `bank_transfer`
  // aren't file transfers — they're deeds that happen ON the host, so routing
  // them through `beginExfil` was a semantic mismatch that also produced the
  // "clicked delete, disconnected, mission never completed" bug — a bailed
  // exfil orphaned the delivery and left `objectiveDone` false.
  const onRecordAction = (file: ServerFile) => {
    SoundEngine.uiClick();
    if (!recordTargeted) {
      grabFile(file);
      return;
    }
    if (immediateVerb && wantedFile && file.subject !== wantedFile.subject) {
      refuse('wrong-record', 'Read the subjects.');
      return;
    }
    forgeAndDeliver(file, activeMission!.type, activeMission!.id, {
      instant: immediateVerb,
    });
  };

  // Leave cleanly: hand off to the log-scrub phase, then a clean disconnect.
  // (The top ⏻ DISCONNECT is the quick bail that leaves footprints instead.)
  // Derived, not reset in an effect: once the last transfer lands the warning
  // is simply no longer true, and the next click is an ordinary clean exit.
  const leaveWarning = leaveArmed && exfils.length > 0;
  const scrubAndDisconnect = () => {
    SoundEngine.uiClick();
    if (exfils.length > 0 && !leaveWarning) {
      setLeaveArmed(true);
      return;
    }
    setPhase('cleaning');
  };

  // Plain function (not a hook) — it's declared after the `if (!target)` early
  // return, so a useCallback here would be a conditional hook. A fresh closure
  // per render is fine for a button handler.
  const engageAutopilot = () => {
    autopilotRef.current = true;
    // Muscle memory acts instantly and correctly: a record-targeted contract
    // auto-picks the *right* record; sabotage/freelance fire the verb button.
    // Autopilot is a one-shot: do the deed, then scrub-and-leave (it doesn't
    // free-roam), so it stays a clean "I don't want to hand-play this" button.
    if (recordTargeted) {
      const rec = wantedFile ?? files[0];
      if (rec) {
        // Instant: autopilot advances straight to log-scrub, so a durational
        // transfer would be abandoned before it lands (#156).
        forgeAndDeliver(rec, activeMission!.type, activeMission!.id, { instant: true });
        setPhase('cleaning');
        return;
      }
    }
    if ((!requiredAction || requiredAction === 'COPY FILE') && files[0]) {
      grabFile(files[0], { instant: true });
    } else {
      handleAction(requiredAction ?? buttonActions[0]?.label ?? 'COPY FILE');
    }
    setPhase('cleaning');
  };

  return (
    <HackOverlay
      title="CONNECTION ESTABLISHED"
      subtitle={
        <>
          host: <span className="text-primary">{target.name}</span> · ip:{' '}
          <span className="text-accent">{target.ip}</span> · user:{' '}
          <span className="text-primary">root (escalated)</span>
        </>
      }
      autopilot={
        <AutopilotButton eligibility={eligibility} onEngage={engageAutopilot} />
      }
      footer={
        activeMission ? (
          <div className="text-[10px] text-muted mt-2 tracking-widest">
            briefing: <span className="text-accent italic">"{activeMission.description.slice(0, 90)}{activeMission.description.length > 90 ? '…' : ''}"</span>
          </div>
        ) : (
          <div className="text-[10px] text-muted mt-2 tracking-widest italic">
            no contract — freelance hack. pick an action.
          </div>
        )
      }
    >
      {/* Draw-on-connect: the target's generative sigil sweeps itself in as the
          connection lands. Mounts fresh per session so the reveal plays once. */}
      <div className="flex items-center gap-3 mb-3 pb-3 border-b border-border/60">
        <ServerSigil
          key={session?.id}
          input={{
            id: target.id,
            type: target.type,
            securityLevel: target.securityLevel,
            owner: target.owner,
            breached: true,
          }}
          size={44}
          draw
        />
        <div className="min-w-0">
          <div className="text-primary text-[11px] tracking-widest truncate">
            {target.name}
          </div>
          <div className="text-muted text-[9px] tracking-widest">
            {target.type.toUpperCase()} · SEC {target.securityLevel} · {target.ip}
          </div>
        </div>
      </div>

      {isRecordEdit && activeMission!.recordEdit && (
        <div className="border border-accent bg-background p-3 mb-3 text-[11px] flex items-center justify-between gap-3">
          <div>
            <div className="text-accent tracking-widest">◈ RECORD EDIT</div>
            <div className="text-muted mt-1">
              {activeMission!.employer} wants you to {VERB_PHRASE[activeMission!.type]}{' '}
              <span className="text-primary">{activeMission!.recordEdit.subjectName}</span>. You're on
              the right registry — apply it.
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              const ok = useGameStore.getState().applyRecordEdit(activeMission!.id);
              if (ok) {
                useUIStore.getState().pushToast({
                  kind: 'success',
                  title: 'RECORD ALTERED',
                  body: `${activeMission!.recordEdit!.subjectName}'s record is changed. Scrub your hops and get out.`,
                  ttl: 4500,
                });
              }
            }}
            className="px-3 py-1 border border-primary text-primary hover:bg-primary hover:text-background tracking-widest whitespace-nowrap"
          >
            {MissionEngine.getRequiredAction(activeMission!.type)}
          </button>
        </div>
      )}

      {isFramePlant && (
        <div className="border border-danger bg-background p-3 mb-3 text-[11px] flex items-center justify-between gap-3">
          <div>
            <div className="text-danger tracking-widest">◈ FRAME — CONVICTION</div>
            <div className="text-muted mt-1">
              Plant "{activeMission!.frameTarget!.charge}" on{' '}
              <span className="text-primary">{activeMission!.frameTarget!.subjectName}</span>. Also
              falsify a log on the crime host (LogForge) to pin them — both keys close it.
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              const done = useGameStore.getState().plantFrameConviction(activeMission!.id);
              useUIStore.getState().pushToast({
                kind: done ? 'success' : 'info',
                title: done ? 'FRAME COMPLETE' : 'CONVICTION PLANTED',
                body: done
                  ? `${activeMission!.frameTarget!.subjectName} is framed — both keys landed.`
                  : `Conviction planted. Now falsify the crime-host log (LogForge) to pin them.`,
                ttl: 4500,
              });
            }}
            className="px-3 py-1 border border-danger text-danger hover:bg-danger hover:text-background tracking-widest whitespace-nowrap"
          >
            PLANT CONVICTION
          </button>
        </div>
      )}

      {recordTargeted && wantedFile && (
        <div className="border border-accent/50 bg-background p-2 mb-3 text-[11px]">
          <span className="text-accent tracking-widest">◈ CONTRACT TARGET</span>
          <span className="text-muted">
            {' '}— {activeMission!.employer} wants you to{' '}
            {VERB_PHRASE[activeMission!.type]}{' '}
          </span>
          <span className="text-primary">"{wantedFile.subject}"</span>
          <div className="text-muted text-[9px] italic mt-0.5">
            {hasFileIntel ? (
              <>
                <span className="text-accent">◈ cold-approach exploit</span> —
                your offline read already found it:{' '}
                <span className="text-primary">{wantedFile.name}</span> is the
                record. No need to read the rest.
              </>
            ) : (
              <>
                the filename won't tell you which — peek/cat each record to read
                its subject, then <span className="text-accent">{rowVerb}</span>{' '}
                the match
              </>
            )}
          </div>
        </div>
      )}

      {/* Screen-graph nav — a hacked host is a place you navigate (#157). A
          locked door (ADMIN) is shown dimmed, not hidden. The rotating monitor
          (#155) marks whichever screen its beam is on right now. */}
      <div className="flex flex-wrap items-center gap-1 mb-3 border-b border-border pb-1 text-[10px] tracking-widest">
        {screens.map((s) => {
          const watched = watchedScreen?.id === s.id;
          const hot = watched && monitorView.dwelling;
          return (
            <button
              key={s.id}
              type="button"
              disabled={s.locked}
              onClick={() => {
                if (s.locked) return;
                SoundEngine.uiClick();
                setScreen(s.id);
              }}
              title={
                s.locked
                  ? 'requires deeper access — not yet'
                  : hot
                    ? 'the monitor is watching this screen right now — acting here spikes the trace'
                    : undefined
              }
              className={[
                'px-2 py-0.5 border whitespace-nowrap',
                s.locked
                  ? 'border-border/50 text-muted opacity-40 cursor-not-allowed'
                  : hot
                    ? 'border-danger text-danger'
                    : screen === s.id
                      ? 'border-primary text-primary'
                      : 'border-border text-muted hover:border-accent hover:text-accent',
              ].join(' ')}
            >
              {s.locked ? `◇ ${s.label}` : hot ? `◉ ${s.label}` : watched ? `◌ ${s.label}` : s.label}
            </button>
          );
        })}
        <span className="ml-auto flex items-center gap-1 whitespace-nowrap">
          {monitorView.dwelling ? (
            <span
              className={onWatchedScreen ? 'text-danger glitch' : 'text-warn'}
              title="Rotating system monitor — it dwells on one screen at a time. Act on the watched screen while it dwells and it spikes your trace."
            >
              ◉ MONITOR ▸ {watchedScreen?.label}
            </span>
          ) : (
            <span className="text-muted" title="The monitor's beam is between dwells — a safe moment to act.">
              ◌ monitor ▸ next {monitorView.ticksUntilShift}t
            </span>
          )}
        </span>
      </div>

      {/* Bandwidth-gated transfers in flight (#156) sharing the CPU priority
          pool (#221): each file leaves over time, the trace climbing throughout,
          and progress advances by that transfer's slice of one CPU budget. Rush
          one with its slider and the rest crawl. Bail and it's gone. */}
      {exfils.length > 0 &&
        (() => {
          const list = exfils;
          const budget = CpuPoolEngine.budgetFor(
            RequirementsEngine.capacity(hardware).cpu,
          );
          const shares = CpuPoolEngine.normalize(list.map((x) => x.weight));
          const rates = CpuPoolEngine.rates(list.map((x) => x.weight), budget);
          return (
            <div className="border border-accent/50 bg-background p-2 mb-3">
              <div className="flex items-center justify-between type-micro tracking-widest mb-1">
                <span className="text-accent">
                  ⇅ EXFIL — CPU POOL · budget {budget.toFixed(1)}/t
                </span>
                <span className="text-muted">
                  {list.length > 1
                    ? 'drag PRIORITY to rush one — the rest starve'
                    : "don't bail before it lands"}
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                {list.map((x, i) => {
                  const pct = Math.min(100, Math.round((x.progress / x.totalTicks) * 100));
                  const left = Math.max(1, Math.ceil((x.totalTicks - x.progress) / rates[i]));
                  return (
                    <div key={x.id} className="flex items-center gap-2 text-[10px]">
                      <span
                        className="text-primary truncate w-[150px]"
                        title={x.label}
                      >
                        {x.label}
                      </span>
                      <span className="text-muted tabular-nums w-[52px]">
                        {fmtSize(x.sizeKb)}
                      </span>
                      <div className="flex-1 h-1 bg-surface border border-border overflow-hidden">
                        <div
                          className="h-full bg-accent"
                          style={{ width: `${pct}%`, transition: 'width 0.3s linear' }}
                        />
                      </div>
                      <input
                        type="range"
                        min={CpuPoolEngine.WEIGHT_MIN}
                        max={CpuPoolEngine.WEIGHT_MAX}
                        step={1}
                        value={x.weight}
                        onChange={(e) => setExfilWeight(x.id, Number(e.target.value))}
                        title={`CPU priority — ${Math.round(shares[i] * 100)}% of the pool`}
                        className="w-[70px] accent-accent"
                      />
                      <span className="text-accent tabular-nums w-[34px] text-right">
                        {Math.round(shares[i] * 100)}%
                      </span>
                      <span className="text-muted tabular-nums w-[52px] text-right">
                        {left}t left
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

      {screen === 'files' && (
        <>
      <div className="border border-border bg-background p-3 text-[11px] text-primary font-mono mb-4">
        <div className="text-muted mb-1">
          {'> '}ls {path}/
        </div>
        <div className="max-h-64 overflow-y-auto">
          {files.map((f) => {
            const isPeeked = peeked.has(f.name);
            const wasSeen = seenPeeks.has(f.name);
            const acted = rowActed(f.name);
            const isMatch =
              recordTargeted && wantedFile && f.subject === wantedFile.subject;
            // Recovery path: if this row is the contract's wanted record and
            // the contract deed hasn't landed yet, unblock the button even
            // though `exfiltratedFiles` says it was "done" — a stale save
            // from before the immediate-verb / orphan-mark fix has that
            // mark AND a mission that is still open. Bounded to the exact
            // bug case (record-targeted contract, wantedFile match,
            // objective not done) so a legitimately-completed record can
            // never re-fire.
            const canRetryDeed =
              !!activeMission &&
              recordTargeted &&
              !!isMatch &&
              !session?.objectiveDone;
            const rowDisabled = acted && !canRetryDeed;
            return (
              <div key={f.name} className="px-1 py-0.5">
                {/* The name is the only part allowed to give: on a phone the
                    size and both buttons used to wrap instead ("18,923 / KB",
                    "↓ / copy"), so every row had a different height. */}
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={[
                      'min-w-0 break-all',
                      rowDisabled
                        ? 'text-muted line-through'
                        : hasFileIntel && isMatch
                          ? 'text-accent'
                          : 'text-primary',
                    ].join(' ')}
                  >
                    {hasFileIntel && isMatch ? '◈ ' : '  '}
                    {f.name}
                  </span>
                  <span className="flex items-center gap-2 text-muted shrink-0 whitespace-nowrap">
                    <span className="hidden min-[420px]:inline">{f.sizeKb.toLocaleString()} KB</span>
                    <span className="min-[420px]:hidden">{fmtSize(f.sizeKb)}</span>
                    <button
                      type="button"
                      onClick={() => togglePeek(f.name)}
                      title="cat — read this record without acting on it"
                      className={[
                        'tap border px-2 py-1 min-h-[32px] text-[10px]',
                        wasSeen && !isPeeked
                          ? 'border-border text-muted opacity-60 hover:border-accent hover:text-accent'
                          : 'border-border hover:border-accent hover:text-accent active:border-accent active:text-accent',
                      ].join(' ')}
                    >
                      {isPeeked ? 'hide' : wasSeen ? '✓ read' : 'peek'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRecordAction(f)}
                      disabled={rowDisabled}
                      title={
                        rowDisabled
                          ? 'already done on this record'
                          : canRetryDeed && acted
                            ? `retry ${rowVerb} — previous attempt didn't confirm`
                            : recordTargeted
                              ? `${rowVerb} this record (contract action)`
                              : 'download this file → vault'
                      }
                      className={[
                        'tap border px-2 py-1 min-h-[32px] text-[10px]',
                        rowDisabled
                          ? 'border-border text-muted opacity-40 cursor-not-allowed'
                          : 'border-border hover:border-primary hover:text-primary active:border-primary active:text-primary',
                      ].join(' ')}
                    >
                      {rowDisabled ? '✓ done' : rowVerb}
                    </button>
                  </span>
                </div>
                {/* Held file intel reveals the matching record without a peek —
                    that IS the skip of the read-the-files search. */}
                {(isPeeked || (hasFileIntel && isMatch)) && (
                  <div className="ml-3 mt-0.5 mb-1 border-l border-border pl-2 text-[9px]">
                    {f.subject ? (
                      <span
                        className={isMatch ? 'text-primary' : 'text-muted'}
                      >
                        subject of record: {f.subject}
                        {isMatch &&
                          (hasFileIntel
                            ? ' ✓ named by your cold-approach exploit'
                            : ' ✓ matches contract')}
                      </span>
                    ) : (
                      <span className="text-vance">
                        {f.isEasterEgg
                          ? '✶ no record subject — this is something else entirely'
                          : '(no record subject)'}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-1 text-muted text-[9px] italic">
          {recordTargeted
            ? `peek to read each record · ${rowVerb} the one the contract named · or use the shell`
            : 'peek to read · download to pull into your vault · or use the shell below'}
        </div>
      </div>

      {!recordTargeted && buttonActions.length > 0 && (
        <div className="flex items-center justify-center gap-2 flex-wrap">
          {buttonActions.map((a) => {
            const done = actedVerbs.has(a.label);
            return (
              <button
                key={a.label}
                type="button"
                onClick={() => handleAction(a.label)}
                disabled={done}
                title={done ? 'already done this session' : undefined}
                className={[
                  'tap px-4 py-2.5 min-h-[44px] border text-[11px] tracking-widest',
                  done
                    ? 'border-border text-muted opacity-40 cursor-not-allowed'
                    : 'border-border text-muted hover:border-accent hover:text-accent active:border-accent active:text-accent',
                ].join(' ')}
              >
                [ {done ? `${a.label} ✓` : a.label} ]
              </button>
            );
          })}
        </div>
      )}
      <div className="text-center text-[9px] text-muted mt-4 tracking-widest italic">
        {recordTargeted
          ? 'wrong record = +8% trace · read the subjects before you act'
          : 'wrong action = +8% trace · read the briefing'}
        <br />
        you're inside — reading is free, each grab/deed spikes the trace. look
        around, then disconnect when you're done.
      </div>
        </>
      )}

      {screen === 'links' && (
        <div className="border border-border bg-background p-3 text-[11px] mb-4">
          <div className="text-muted mb-2">{'> '}links — hosts {target.name} talks to</div>
          {target.connections.length === 0 ? (
            <div className="text-muted italic">no outbound links on this host.</div>
          ) : (
            target.connections.map((id) => {
              const nb = getServerById(id);
              const known = discoveredServerIds.includes(id);
              return (
                <div key={id} className="flex items-center justify-between px-1 py-1">
                  <span className={known ? 'text-primary' : 'text-accent'}>
                    {known ? '  ' : '◈ '}
                    {nb?.name ?? id}
                    <span className="text-muted ml-2 text-[9px]">{nb?.ip ?? '?.?.?.?'}</span>
                  </span>
                  {known ? (
                    <span className="text-muted text-[9px] tracking-widest">◈ ON MAP</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        SoundEngine.uiClick();
                        discoverServer(id);
                      }}
                      className="tap border border-accent text-accent px-2 py-1 min-h-[32px] text-[10px] hover:bg-accent hover:text-background"
                    >
                      [ STORE ]
                    </button>
                  )}
                </div>
              );
            })
          )}
          <div className="mt-2 text-muted text-[9px] italic">
            store a link to add it to your NetMap — this is how the map grows.
          </div>
        </div>
      )}

      {screen === 'admin' && (() => {
        const owner = ownerIdentityFor(target.id);
        const civil = owner ? getPopulation().civil(owner.id) : undefined;
        return (
          <div className="border border-border bg-background p-3 text-[11px] mb-4">
            <div className="text-muted mb-2">{'> '}admin — who runs {target.name}</div>
            {owner ? (
              <div className="space-y-1">
                <div>
                  <span className="text-muted">administered by:</span>{' '}
                  <span className="text-primary">{owner.name}</span>
                  {owner.handle && <span className="text-accent"> · aka {owner.handle}</span>}
                </div>
                {civil && (
                  <div className="text-muted text-[10px]">
                    civil id {civil.ssn} · dob {civil.dob} · {civil.status}
                  </div>
                )}
                <div className="mt-2 text-muted text-[9px] italic">
                  a real person — pull their full record on the Civil / Criminal / Academic
                  registries, or make them your next relay.
                </div>
              </div>
            ) : (
              <div className="text-muted italic">administrator record unavailable.</div>
            )}
          </div>
        );
      })()}

      {screen === 'logs' && (
        <div className="border border-border bg-background p-3 text-[11px] mb-4">
          <div className="text-muted mb-2">{'> '}last — access log on {target.name}</div>
          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {target.logs.filter((l) => !l.deleted).length === 0 ? (
              <div className="text-muted italic">log is clean — nothing recorded.</div>
            ) : (
              target.logs
                .filter((l) => !l.deleted)
                .map((l) => (
                  <div key={l.id} className={l.player ? 'text-vance' : 'text-muted'}>
                    {l.player ? '⚠ ' : '  '}
                    {l.action} — logged as {l.sourceIp}
                    {l.player ? ' (your ghost hop)' : ''}
                  </div>
                ))
            )}
          </div>
          <div className="mt-2 text-muted text-[9px] italic">
            your prints are logged as your last bounce hop — scrub them on the way out.
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={scrubAndDisconnect}
        title="Scrub your bounce-route logs on the way out — a clean exit that leaves no footprint. (The top ⏻ DISCONNECT bails faster but leaves an access log.)"
        className={[
          'tap mt-3 w-full min-h-11 py-2 border text-[10px] tracking-[0.2em]',
          leaveWarning
            ? 'border-warn text-warn bg-warn/10 hover:bg-warn hover:text-background active:bg-warn active:text-background'
            : 'border-primary/60 text-primary hover:bg-primary hover:text-background active:bg-primary active:text-background',
        ].join(' ')}
      >
        {leaveWarning
          ? `⚠ ${exfils.length} TRANSFER${exfils.length === 1 ? '' : 'S'} STILL ON THE WIRE — CLICK AGAIN TO ABANDON ${exfils.length === 1 ? 'IT' : 'THEM'} AND LEAVE`
          : exfils.length > 0
            ? '⇥ SCRUB LOGS & DISCONNECT · transfer in flight'
            : '⇥ SCRUB LOGS & DISCONNECT'}
      </button>

      <RemoteShell
        target={target}
        onDownload={grabFile}
        onLeave={() => setPhase('cleaning')}
      />

      <SideChannelStrip target={target} />
      {target.sector === 'gambling' && <LaunderPanel target={target} />}
    </HackOverlay>
  );
}

const SHELL_TONE: Record<string, string> = {
  default: 'text-primary',
  muted: 'text-muted',
  accent: 'text-accent',
  primary: 'text-primary',
  danger: 'text-danger',
  egg: 'text-vance',
};

/**
 * A live shell into the compromised host. Mirrors the mouse actions for
 * power users: `ls`, `cat <file>`, `download <file>`, `logs`, `disconnect`.
 */
function RemoteShell({
  target,
  onDownload,
  onLeave,
}: {
  target: import('../../types/network').WorldServer;
  onDownload: (file: ServerFile) => void;
  onLeave: () => void;
}) {
  const [lines, setLines] = useState<
    Array<{ prompt?: string; body: ShellLine[] }>
  >([
    {
      body: [
        { text: `logged in as root@${target.name}`, tone: 'accent' },
        { text: 'type `help` · `ls` · `cat <file>` · `download <file>`', tone: 'muted' },
      ],
    },
  ]);
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
  }, [lines]);

  const { cycle, reset: resetCompletion } = useShellCompletion(
    input,
    setInput,
    { mode: 'remote', server: target },
    (typed, matches) =>
      setLines((l) => [
        ...l,
        { prompt: typed, body: [{ text: '  ' + matches.join('   '), tone: 'muted' }] },
      ]),
  );

  const submit = () => {
    resetCompletion();
    const raw = input;
    setInput('');
    SoundEngine.keyThock?.();
    const res = ShellEngine.run(raw, { mode: 'remote', server: target });
    if (res.clear) {
      setLines([]);
    } else {
      setLines((l) => [...l, { prompt: raw, body: res.lines }]);
    }
    if (res.download) onDownload(res.download);
    if (res.disconnect) onLeave();
  };

  return (
    <div className="mt-5 border-t border-border pt-3">
      <div className="text-[9px] tracking-[0.3em] text-muted mb-2">
        ⌨ REMOTE SHELL · root@{target.ip}
      </div>
      <div
        className="border border-border bg-background p-2 font-mono text-[10px] cursor-text"
        onClick={() => inputRef.current?.focus()}
      >
        <div ref={scrollRef} className="max-h-28 overflow-y-auto leading-relaxed">
          {lines.map((entry, i) => (
            <div key={i}>
              {entry.prompt !== undefined && (
                <div>
                  <span className="text-primary">root@{target.name}</span>
                  <span className="text-muted"># </span>
                  <span className="text-primary">{entry.prompt}</span>
                </div>
              )}
              {entry.body.map((l, j) => (
                <div key={j} className={SHELL_TONE[l.tone ?? 'default']}>
                  {l.text || ' '}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="flex items-center pt-1">
          <span className="text-primary">root@{target.name}</span>
          <span className="text-muted"># </span>
          <input
            ref={inputRef}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            inputMode="text"
            enterKeyHint="send"
            value={input}
            onChange={(e) => {
              resetCompletion();
              setInput(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault();
                cycle(e.shiftKey); // Shift+Tab cycles backward
              } else if (e.key === 'Enter') submit();
            }}
            className="flex-1 bg-transparent outline-hidden text-primary ml-1"
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Systemic payloads for side channels that do more than pay credits — each wires
 * into another system. Keyed by the channel's stable id so a sector's flavour
 * channel and its synergy payload stay decoupled. Synergy slices register their
 * effects here (location → intel, sim-swap → maintainer blind spot, …).
 */
/** Hops of scanner range a satellite UPLINK PIGGYBACK adds for its window. */
const SATELLITE_SCANNER_BONUS = 2;

/**
 * The server a SIM-SWAP on this telecom host compromises: the hardest connected
 * host the carrier routes for that you don't already own. Undefined if the host
 * links only to owned nodes.
 */
function simSwapVictimFor(
  host: import('../../types/network').WorldServer,
): import('../../types/network').WorldServer | undefined {
  const servers = useNetworkStore.getState().servers;
  return host.connections
    .map((id) => servers.find((s) => s.id === id))
    .filter(
      (s): s is import('../../types/network').WorldServer =>
        !!s && !s.owned && s.id !== 'gateway',
    )
    .sort((a, b) => b.securityLevel - a.securityLevel)[0];
}

function applyChannelSideEffect(
  channelId: string,
  target: import('../../types/network').WorldServer,
) {
  const now = useGameStore.getState().clock.tick;
  switch (channelId) {
    case 'ics-blackout':
      // Darken this region for a window — cooler trace on any route through it.
      useNetworkStore.getState().induceBlackout(target.id, now);
      break;
    case 'aero-uplink':
      // Piggyback the satellite uplink — widen the scanner reach map-wide.
      useNetworkStore.getState().boostScanner(SATELLITE_SCANNER_BONUS, now);
      break;
    case 'idp-federate': {
      // Forge a federation token: pre-solve auth on every tenant this IdP trusts.
      const tenants = target.federates ?? [];
      const opened = usePlayerStore
        .getState()
        .forgeFederationToken(target.id, tenants, now);
      useUIStore.getState().pushToast({
        kind: opened.length > 0 ? 'success' : 'warning',
        title: 'FEDERATION TOKEN FORGED',
        body:
          opened.length > 0
            ? `${opened.length} tenant${opened.length === 1 ? '' : 's'} trust this IdP — their auth phase is pre-solved for a window.`
            : 'This IdP federates no reachable tenants.',
        ttl: 6000,
      });
      break;
    }
    case 'tel-location': {
      // Pull the location trail of a connected host's maintainer — the same
      // person a SIM-SWAP compromises and a later phish can target. Banked as a
      // `telecom` record via the existing captureRecord seam; if the carrier
      // links only to owned nodes, fall back to a host subscriber so the pull is
      // never wasted.
      const victim = simSwapVictimFor(target);
      const subject = victim
        ? ownerIdentityFor(victim.id)
        : telecomSubjectForHost(target.id);
      if (subject) {
        usePlayerStore
          .getState()
          .captureRecord(subject.id, 'telecom', target.id, now);
      }
      break;
    }
    case 'tel-simswap': {
      // Intercept the 2FA of a connected host's maintainer — the hardest linked
      // server the carrier routes for. Grants a login for the NEXT breach of it
      // (auth pre-solve + Sentinel blind spot) via the credential seam.
      const victim = simSwapVictimFor(target);
      if (victim) {
        usePlayerStore.getState().simSwapMaintainer(victim.id, now);
        useUIStore.getState().pushToast({
          kind: 'success',
          title: 'SIM-SWAP → 2FA INTERCEPTED',
          body: `${victim.name}'s maintainer is compromised — your next breach of it starts blind-side.`,
          ttl: 6000,
        });
      }
      break;
    }
    default:
      break;
  }
}

function SideChannelStrip({
  target,
}: {
  target: import('../../types/network').WorldServer;
}) {
  const meta = SECTOR_META[target.sector];
  const channels = SECTOR_SIDE_CHANNELS[target.sector] ?? [];
  const [usedThisSession, setUsedThisSession] = useState<string[]>([]);
  // Live server (cooldowns live on the store copy, not the static data table)
  // + current tick, so a spent channel greys out and shows its refill timer.
  const liveServer = useNetworkStore((s) =>
    s.servers.find((sv) => sv.id === target.id),
  );
  const tick = useGameStore((s) => s.clock.tick);

  if (channels.length === 0) return null;

  const fireChannel = (id: string) => {
    const channel = channels.find((c) => c.id === id);
    if (!channel) return;
    // Guard against a farm: a channel on cooldown for this host pays nothing.
    const server = useNetworkStore.getState().servers.find((sv) => sv.id === target.id);
    const now = useGameStore.getState().clock.tick;
    if (usedThisSession.includes(id)) return;
    if (server && SideChannelEngine.isOnCooldown(server, id, now)) return;
    SoundEngine.creditGain();
    useNetworkStore.getState().bumpTrace(channel.traceCost);
    useGameStore.getState().addCredits(channel.reward);
    usePlayerStore.getState().gainRating(1);
    if (channel.heatBump) {
      usePlayerStore.getState().addHeat(channel.heatBump);
    }
    if (channel.stockShockPercent) {
      // Shock the target server's stock if it's tracked.
      usePlayerStore.getState().shockStock(target.id, channel.stockShockPercent);
    }
    // Systemic side-channel payloads: some channels do more than pay credits —
    // they wire into another system (a blackout darkens the map, a location pull
    // banks intel, a SIM-swap opens a door). Keyed by the stable channel id.
    applyChannelSideEffect(id, target);
    useUIStore.getState().pushToast({
      kind: 'success',
      title: `[${meta.label}] ${channel.label}`,
      body: `+¢${channel.reward.toLocaleString()} · +${channel.traceCost}% trace${channel.heatBump ? ` · +${channel.heatBump} heat` : ''}`,
      ttl: 4000,
    });
    // Spend the channel: it can't be pulled again on THIS host for a while,
    // even across disconnect/reconnect. Kills the reconnect-to-farm exploit.
    useNetworkStore
      .getState()
      .lockSideChannel(target.id, id, now + SideChannelEngine.COOLDOWN_TICKS);
    const nextUsed = [...usedThisSession, id];
    setUsedThisSession(nextUsed);
    // Pulling 2+ side channels alerts the target IT department — harden
    // the server so the freelance loop stays in tension with the world.
    if (nextUsed.length >= 2) {
      useNetworkStore.getState().hardenServer(target.id);
      useGameStore.getState().addMail({
        from: target.owner,
        subject: 'security audit notice',
        body: `Internal incident response has flagged anomalous activity on ${target.name}. Effective immediately, perimeter security has been reinforced. Logs forwarded to our retained counsel.`,
        read: false,
        faction: 'neutral',
      });
    }
  };

  return (
    <div className="mt-5 border-t border-border pt-3">
      <div className="text-[9px] tracking-[0.3em] mb-2 flex items-center justify-between">
        <span style={{ color: meta.accent }}>
          {meta.glyph} {meta.label} SIDE CHANNELS
        </span>
        <span className="text-muted italic normal-case">{meta.blurb}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {channels.map((c) => {
          const remaining = liveServer
            ? SideChannelEngine.remainingTicks(liveServer, c.id, tick)
            : 0;
          const spent = usedThisSession.includes(c.id) || remaining > 0;
          return (
            <button
              key={c.id}
              type="button"
              disabled={spent}
              onClick={() => fireChannel(c.id)}
              title={
                spent
                  ? `tapped out — refills in ${SideChannelEngine.formatRemaining(remaining)}`
                  : c.blurb
              }
              className={[
                'px-2 py-1 border text-[10px] tracking-widest text-left',
                spent
                  ? 'border-border text-muted opacity-40 cursor-not-allowed'
                  : 'border-border text-muted hover:border-accent hover:text-accent',
              ].join(' ')}
              style={spent ? {} : { borderColor: meta.accent + '55' }}
            >
              <div style={{ color: spent ? undefined : meta.accent }}>
                {c.label}
              </div>
              <div className="text-[9px] text-muted">
                {spent
                  ? `◷ refills ${SideChannelEngine.formatRemaining(remaining)}`
                  : `+¢${c.reward} · +${c.traceCost}% trace`}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Casino LAUNDER panel — the first active heat sink. Feed a tranche of dirty
 * credits through the floor: it comes back minus the house fee, and the heat
 * that was building on you cools. The pure LaunderEngine owns the curve; the
 * per-visit cap plus the host cooldown (reusing the side-channel cooldown, keyed
 * `gam-launder`) stop it being a one-click heat reset.
 */
const LAUNDER_CHANNEL_ID = 'gam-launder';
const LAUNDER_TRANCHES = [2000, 5000, 10000];

function LaunderPanel({
  target,
}: {
  target: import('../../types/network').WorldServer;
}) {
  const meta = SECTOR_META[target.sector];
  const credits = useGameStore((s) => s.credits);
  const heat = usePlayerStore((s) => s.heat);
  const tick = useGameStore((s) => s.clock.tick);
  const liveServer = useNetworkStore((s) =>
    s.servers.find((sv) => sv.id === target.id),
  );
  const remaining = liveServer
    ? SideChannelEngine.remainingTicks(liveServer, LAUNDER_CHANNEL_ID, tick)
    : 0;
  const onCooldown = remaining > 0;

  const wash = (amount: number) => {
    const now = useGameStore.getState().clock.tick;
    const server = useNetworkStore.getState().servers.find((sv) => sv.id === target.id);
    if (server && SideChannelEngine.isOnCooldown(server, LAUNDER_CHANNEL_ID, now)) return;
    const nowHeat = usePlayerStore.getState().heat;
    const nowCredits = useGameStore.getState().credits;
    if (nowCredits < amount || nowHeat <= 0) return;
    const { fee, heatCleaned } = LaunderEngine.quote(amount, nowHeat);
    if (heatCleaned <= 0) return;
    SoundEngine.creditGain();
    useGameStore.getState().addCredits(-fee);
    usePlayerStore.getState().addHeat(-heatCleaned);
    useNetworkStore
      .getState()
      .lockSideChannel(target.id, LAUNDER_CHANNEL_ID, now + SideChannelEngine.COOLDOWN_TICKS);
    useUIStore.getState().pushToast({
      kind: 'success',
      title: `[${meta.label}] LAUNDER`,
      body: `−${heatCleaned} heat · house fee ¢${fee.toLocaleString()}`,
      ttl: 4000,
    });
  };

  return (
    <div className="mt-3 border-t border-border pt-3">
      <div className="text-[9px] tracking-[0.3em] mb-2 flex items-center justify-between">
        <span style={{ color: meta.accent }}>♠ LAUNDER — HEAT SINK</span>
        <span className="text-muted italic normal-case">
          heat {Math.round(heat)} · washes clean the paper trail
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {LAUNDER_TRANCHES.map((amount) => {
          const { fee, heatCleaned } = LaunderEngine.quote(amount, heat);
          const affordable = credits >= amount;
          const disabled = onCooldown || !affordable || heat <= 0 || heatCleaned <= 0;
          return (
            <button
              key={amount}
              type="button"
              disabled={disabled}
              onClick={() => wash(amount)}
              title={
                onCooldown
                  ? `the floor is watching — try again in ${SideChannelEngine.formatRemaining(remaining)}`
                  : !affordable
                    ? `need ¢${amount.toLocaleString()} of liquidity to run through`
                    : heat <= 0
                      ? 'no heat to wash'
                      : `wash ¢${amount.toLocaleString()} → −${heatCleaned} heat, fee ¢${fee.toLocaleString()}`
              }
              className={[
                'px-2 py-1 border text-[10px] tracking-widest text-left',
                disabled
                  ? 'border-border text-muted opacity-40 cursor-not-allowed'
                  : 'border-border text-muted hover:border-accent hover:text-accent',
              ].join(' ')}
              style={disabled ? {} : { borderColor: meta.accent + '55' }}
            >
              <div style={{ color: disabled ? undefined : meta.accent }}>
                WASH ¢{(amount / 1000).toFixed(0)}k
              </div>
              <div className="text-[9px] text-muted">
                {onCooldown
                  ? `◷ ${SideChannelEngine.formatRemaining(remaining)}`
                  : `−${heatCleaned} heat · fee ¢${fee.toLocaleString()}`}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
