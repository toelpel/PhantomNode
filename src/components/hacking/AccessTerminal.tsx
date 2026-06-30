import { useCallback, useMemo, useRef, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { getServerById } from '../../data/servers';
import { MissionEngine } from '../../engine/MissionEngine';
import { MasteryEngine } from '../../engine/MasteryEngine';
import { LootForge } from '../../engine/LootForge';
import { SoundEngine } from '../../engine/SoundEngine';
import { HackOverlay } from './HackOverlay';
import { AutopilotButton } from './AutopilotButton';
import { useUIStore } from '../../store/uiStore';
import { SECTOR_META, SECTOR_SIDE_CHANNELS } from '../../types/sector';
import type { MissionType } from '../../types/game';

const ALL_ACTIONS: Array<{ type: MissionType; label: string }> = [
  { type: 'steal_file', label: 'COPY FILE' },
  { type: 'delete_record', label: 'DELETE RECORD' },
  { type: 'plant_evidence', label: 'PLANT DATA' },
  { type: 'bank_transfer', label: 'TRANSFER FUNDS' },
  { type: 'sabotage', label: 'SABOTAGE' },
  { type: 'trace_hacker', label: 'TRACE SOURCE' },
];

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

  if (!target) return null;

  const fakeListing =
    target.type === 'bank'
      ? [
          'account_balance.db   [44.2 MB]',
          'wire_transfers.log   [9.4 MB]',
          'audit_q3.enc        [12.1 MB]',
        ]
      : target.type === 'government'
        ? [
            'classified_index.db [62.0 MB]',
            'surveillance_q3.enc [38.7 MB]',
            'personnel.db        [18.0 MB]',
          ]
        : target.type === 'academic'
          ? [
              'student_records.db  [22.0 MB]',
              'grades_2026.xls     [4.1 MB]',
              'disciplinary.enc    [3.0 MB]',
            ]
          : [
              'employee_records_2026.db [12.4 MB]',
              'executive_contracts.enc  [3.2 MB]',
              'payroll_q3.xls           [8.1 MB]',
            ];

  const handleAction = (label: string) => {
    SoundEngine.uiClick();
    if (requiredAction && label !== requiredAction) {
      wrongActionsRef.current += 1;
      const s = useNetworkStore.getState().session;
      if (s) {
        useNetworkStore.setState({
          session: { ...s, traceProgress: Math.min(100, s.traceProgress + 8) },
        });
      }
      return;
    }
    // Forge loot for the vault.
    const matchedMissionType =
      visibleActions.find((a) => a.label === label)?.type ?? null;
    const tick = useGameStore.getState().clock.tick;
    const asset = LootForge.forge({
      server: target,
      missionType: activeMission?.type ?? matchedMissionType,
      tick,
      missionId: activeMission?.id ?? null,
    });
    usePlayerStore.getState().addAsset(asset);
    const deliverableForMission =
      activeMission &&
      asset.forMissionId === activeMission.id &&
      (activeMission.type === 'steal_file' ||
        activeMission.type === 'trace_hacker' ||
        activeMission.type === 'plant_evidence');
    useUIStore.getState().pushToast({
      kind: 'success',
      title: 'ASSET ACQUIRED',
      body: deliverableForMission
        ? `${asset.filename} → vault. Mail it to ${activeMission.employer} to get paid.`
        : `${asset.filename} → vault (resale ¢${asset.saleValue.toLocaleString()})`,
      ttl: 4500,
    });
    if (!autopilotRef.current) {
      usePlayerStore
        .getState()
        .gainMastery(
          'access_terminal',
          target.securityLevel,
          wrongActionsRef.current === 0,
        );
    }
    setPhase('cleaning');
  };

  const engageAutopilot = useCallback(() => {
    autopilotRef.current = true;
    // Diegetic: muscle memory picks the correct verb instantly. If the
    // mission required a specific action, fire it; otherwise pick the
    // first visible one (freelance).
    const chosen =
      requiredAction ?? visibleActions[0]?.label ?? 'COPY FILE';
    handleAction(chosen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requiredAction, visibleActions]);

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
      <div className="border border-border bg-background p-3 text-[11px] text-primary font-mono mb-4">
        <div className="text-muted mb-1">
          {'> '}ls /data/{target.type === 'bank' ? 'finance' : 'personnel'}/
        </div>
        {fakeListing.map((f) => (
          <div key={f} className="text-primary">
            {'  '}
            {f}
          </div>
        ))}
        <div className="mt-2 text-muted">
          {'> '}awaiting input <span className="cursor-blink">▌</span>
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 flex-wrap">
        {visibleActions.map((a) => (
          <button
            key={a.label}
            type="button"
            onClick={() => handleAction(a.label)}
            className="px-3 py-2 border border-border text-muted hover:border-accent hover:text-accent text-[11px] tracking-widest"
          >
            [ {a.label} ]
          </button>
        ))}
      </div>
      <div className="text-center text-[9px] text-muted mt-4 tracking-widest italic">
        wrong action = +8% trace · read the briefing
      </div>

      <SideChannelStrip target={target} />
    </HackOverlay>
  );
}

function SideChannelStrip({
  target,
}: {
  target: import('../../types/network').WorldServer;
}) {
  const meta = SECTOR_META[target.sector];
  const channels = SECTOR_SIDE_CHANNELS[target.sector] ?? [];
  const [usedThisSession, setUsedThisSession] = useState<string[]>([]);

  if (channels.length === 0) return null;

  const fireChannel = (id: string) => {
    if (usedThisSession.includes(id)) return;
    const channel = channels.find((c) => c.id === id);
    if (!channel) return;
    SoundEngine.creditGain();
    const s = useNetworkStore.getState().session;
    if (s) {
      useNetworkStore.setState({
        session: {
          ...s,
          traceProgress: Math.min(100, s.traceProgress + channel.traceCost),
        },
      });
    }
    useGameStore.getState().addCredits(channel.reward);
    usePlayerStore.getState().gainRating(1);
    if (channel.stockShockPercent) {
      // Shock the target server's stock if it's tracked.
      usePlayerStore.getState().shockStock(target.id, channel.stockShockPercent);
    }
    useUIStore.getState().pushToast({
      kind: 'success',
      title: `[${meta.label}] ${channel.label}`,
      body: `+¢${channel.reward.toLocaleString()} · +${channel.traceCost}% trace`,
      ttl: 4000,
    });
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
          const spent = usedThisSession.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              disabled={spent}
              onClick={() => fireChannel(c.id)}
              title={c.blurb}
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
                +¢{c.reward} · +{c.traceCost}% trace
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
