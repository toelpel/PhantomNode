import { useGameStore } from '../../../store/gameStore';
import { usePlayerStore } from '../../../store/playerStore';
import { useMobileStore } from '../../../store/mobileStore';
import { MissionEngine } from '../../../engine/MissionEngine';
import { SoundEngine } from '../../../engine/SoundEngine';
import { getServerById } from '../../../data/servers';
import { FactionEmblem } from '../../ui/Sigil';
import type { Faction } from '../../../types/game';
import { MobileView } from '../MobileView';

const isEmblemFaction = (f: Faction): f is 'helix' | 'vance' =>
  f === 'helix' || f === 'vance';

const FACTION_COLOR: Record<Faction, string> = {
  helix: 'text-helix',
  vance: 'text-vance',
  independent: 'text-primary',
  neutral: 'text-muted',
};

const FACTION_LABEL: Record<Faction, string> = {
  helix: 'HELIX',
  vance: 'VANCE',
  independent: 'INDEP',
  neutral: 'NEUTRAL',
};

/**
 * Full-screen mobile contract board. Same store surface as the desktop
 * MissionBoard (getAvailableMissions / acceptMission), rebuilt with finger-
 * sized cards and full-width action buttons, and navigating via tabs instead of
 * windows (GO → Net, DELIVER → Mail).
 */
export function ContractsView() {
  const missions = useGameStore((s) => s.missions);
  const acceptMission = useGameStore((s) => s.acceptMission);
  const dropActiveMission = useGameStore((s) => s.dropActiveMission);
  const activeMission = useGameStore((s) => s.activeMission);
  const rating = usePlayerStore((s) => s.rating);
  const faction = usePlayerStore((s) => s.faction);
  const setTab = useMobileStore((s) => s.setTab);

  const available = MissionEngine.getAvailableMissions(
    missions,
    rating,
    faction !== 'neutral',
  );
  const tier = MissionEngine.tierForRating(rating);

  return (
    <MobileView
      title="CONTRACTS"
      right={
        <span className="type-micro text-muted tracking-wider">
          {available.length} OPEN · TIER {tier}
        </span>
      }
    >
      {available.length === 0 ? (
        <div className="text-muted italic type-body mt-4 text-center px-6">
          No contracts at your rating. Take side jobs on a target to climb.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {available.map((m) => {
            const target = getServerById(m.targetServerId);
            const isActive = activeMission?.id === m.id;
            return (
              <div
                key={m.id}
                className={[
                  'border bg-background p-3',
                  isActive ? 'border-primary glow-green' : 'border-border',
                ].join(' ')}
              >
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  {isEmblemFaction(m.faction) && (
                    <FactionEmblem faction={m.faction} size={18} />
                  )}
                  <span
                    className={`type-micro tracking-widest ${FACTION_COLOR[m.faction]}`}
                  >
                    [{FACTION_LABEL[m.faction]}]
                  </span>
                  <span className="type-micro text-muted">
                    {'■'.repeat(m.securityLevel)}
                    {'□'.repeat(5 - m.securityLevel)}
                  </span>
                  {m.awaitingDelivery && (
                    <span className="type-micro tracking-[0.2em] text-vance">
                      AWAITING
                    </span>
                  )}
                </div>

                <div className="text-primary type-body leading-snug mb-1">
                  {m.title}
                </div>
                <div className="type-micro text-muted mb-2">
                  target: {target?.name ?? m.targetServerId}
                  {target ? ` (${target.ip})` : ''}
                </div>
                <div className="type-micro text-muted italic leading-relaxed mb-3">
                  {m.description}
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-col leading-tight">
                    <span className="text-accent type-data">
                      ¢{m.reward.toLocaleString()}
                    </span>
                    <span className="type-micro text-muted">
                      +{m.reputationGain} REP
                    </span>
                  </div>

                  {m.awaitingDelivery ? (
                    <button
                      type="button"
                      onClick={() => {
                        SoundEngine.uiClick();
                        setTab('mail');
                      }}
                      className="tap h-11 px-5 border border-vance text-vance type-micro tracking-widest animate-pulse active:bg-vance active:text-background"
                    >
                      DELIVER ✉
                    </button>
                  ) : isActive ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          SoundEngine.uiClick();
                          dropActiveMission(m.id);
                        }}
                        className="tap h-11 px-3 border border-border text-muted type-micro tracking-widest active:border-danger active:text-danger"
                      >
                        DROP
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          SoundEngine.uiClick();
                          setTab('net');
                        }}
                        className="tap h-11 px-6 border border-primary text-primary type-micro tracking-widest glow-green active:bg-primary active:text-background"
                      >
                        GO →
                      </button>
                    </div>
                  ) : m.accepted ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          SoundEngine.uiClick();
                          dropActiveMission(m.id);
                        }}
                        className="tap h-11 px-3 border border-border text-muted type-micro tracking-widest active:border-danger active:text-danger"
                      >
                        DROP
                      </button>
                      <span className="h-11 px-5 flex items-center border border-border text-muted type-micro tracking-widest">
                        ACCEPTED
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        SoundEngine.uiClick();
                        acceptMission(m.id);
                      }}
                      className="tap h-11 px-6 border border-primary-dim text-primary type-micro tracking-widest active:bg-primary active:text-background"
                    >
                      ACCEPT
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </MobileView>
  );
}
