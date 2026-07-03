import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { MissionEngine } from '../../engine/MissionEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import { getServerById } from '../../data/servers';
import { FactionEmblem } from '../ui/Sigil';
import type { Faction } from '../../types/game';

const isEmblemFaction = (f: Faction): f is 'helix' | 'vance' =>
  f === 'helix' || f === 'vance';

const FACTION_COLOR: Record<Faction, string> = {
  helix: 'text-[#00c8ff]',
  vance: 'text-[#e0a020]',
  independent: 'text-primary',
  neutral: 'text-muted',
};

const FACTION_LABEL: Record<Faction, string> = {
  helix: 'HELIX',
  vance: 'VANCE',
  independent: 'INDEPENDENT',
  neutral: 'NEUTRAL',
};

export function MissionBoard() {
  const missions = useGameStore((s) => s.missions);
  const rating = usePlayerStore((s) => s.rating);
  const faction = usePlayerStore((s) => s.faction);
  const completedCount = usePlayerStore((s) => s.completedMissions.length);
  const acceptMission = useGameStore((s) => s.acceptMission);
  const activeMission = useGameStore((s) => s.activeMission);
  const openOrFocusApp = useGameStore((s) => s.openOrFocusApp);
  // Subscribe so rival ETAs re-render as the rival advances across the NetMap.
  const npcAgents = useNetworkStore((s) => s.npcAgents);
  const rivalEta = (missionId: string): number | null =>
    npcAgents.some((n) => n.raceMissionId === missionId)
      ? useNetworkStore.getState().rivalEtaFor(missionId)
      : null;

  const available = MissionEngine.getAvailableMissions(
    missions,
    rating,
    faction !== 'neutral',
  );
  const tier = MissionEngine.tierForRating(rating);

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <div className="flex items-center justify-between border-b border-border pb-2 mb-3">
        <span className="text-primary tracking-[0.2em]">CONTRACTS</span>
        <span className="text-muted text-[10px]">
          {available.length} OPEN · TIER {tier}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto pr-1">
        {available.length === 0 ? (
          <div className="text-muted italic mt-2">
            No contracts available at your rating. Take side jobs to climb.
          </div>
        ) : (
          available.map((m) => {
            const target = getServerById(m.targetServerId);
            const isActive = activeMission?.id === m.id;
            return (
              <div
                key={m.id}
                className={[
                  'mb-2 p-2 border bg-background',
                  isActive
                    ? 'border-primary glow-green'
                    : 'border-border hover:border-accent',
                ].join(' ')}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      {isEmblemFaction(m.faction) && (
                        <FactionEmblem faction={m.faction} size={18} />
                      )}
                      <span
                        className={`text-[10px] tracking-widest ${FACTION_COLOR[m.faction]}`}
                      >
                        [{FACTION_LABEL[m.faction]}]
                      </span>
                      <span className="text-[10px] text-muted">
                        {'■'.repeat(m.securityLevel)}
                        {'□'.repeat(5 - m.securityLevel)}
                      </span>
                      {m.awaitingDelivery && (
                        <span className="text-[9px] tracking-[0.2em] text-[#e0a020]">
                          AWAITING DELIVERY
                        </span>
                      )}
                    </div>
                    <div className="text-primary leading-snug">{m.title}</div>
                    <div className="text-muted text-[10px] mt-1">
                      target: {target?.name ?? m.targetServerId} ({target?.ip})
                    </div>
                  </div>
                  <div className="text-right flex flex-col items-end gap-1">
                    <span className="text-accent">
                      ¢{m.reward.toLocaleString()}
                    </span>
                    <span className="text-muted text-[10px]">
                      +{m.reputationGain} REP
                    </span>
                    {m.awaitingDelivery ? (
                      <button
                        type="button"
                        onClick={() => {
                          SoundEngine.uiClick();
                          openOrFocusApp('mail');
                        }}
                        className="px-2 py-0.5 border border-[#e0a020] text-[#e0a020] text-[10px] tracking-widest animate-pulse"
                      >
                        [DELIVER ✉]
                      </button>
                    ) : isActive ? (
                      <button
                        type="button"
                        onClick={() => {
                          SoundEngine.uiClick();
                          openOrFocusApp('netmap');
                        }}
                        className="px-2 py-0.5 border border-primary text-primary text-[10px] tracking-widest glow-green"
                      >
                        [GO →]
                      </button>
                    ) : m.accepted ? (
                      <span className="px-2 py-0.5 border border-border text-muted text-[10px] tracking-widest">
                        [ACCEPTED]
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          SoundEngine.uiClick();
                          acceptMission(m.id);
                        }}
                        className="px-2 py-0.5 border border-border text-muted hover:border-primary hover:text-primary text-[10px] tracking-widest"
                      >
                        [ACCEPT]
                      </button>
                    )}
                  </div>
                </div>
                <div className="text-muted text-[10px] mt-2 italic leading-relaxed">
                  {m.description}
                </div>
                {(() => {
                  const eta = rivalEta(m.id);
                  return eta != null ? (
                    <div className="text-danger text-[10px] mt-1 tracking-widest animate-pulse">
                      ⚠ RIVAL INBOUND · ETA ~{eta}t — beat them to it
                    </div>
                  ) : null;
                })()}
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-border pt-2 mt-2 text-[10px] text-muted flex items-center justify-between">
        <span>RATING {rating}</span>
        <span>
          FACTION{' '}
          <span className={FACTION_COLOR[faction]}>
            {FACTION_LABEL[faction]}
          </span>
        </span>
        <span>COMPLETED {completedCount}</span>
      </div>
    </div>
  );
}
