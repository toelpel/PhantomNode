import { useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { SegmentMeter } from '../ui/Meter';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { usePlotStore } from '../../store/plotStore';
import { useUIStore } from '../../store/uiStore';
import { MissionEngine } from '../../engine/MissionEngine';
import { BountyEngine } from '../../engine/BountyEngine';
import {
  BRIEFING_QUESTIONS,
  QUESTION_LABEL,
  type BriefingAnswer,
} from '../../engine/BriefingEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import { getServerById } from '../../data/servers';
import { FactionEmblem } from '../ui/Sigil';
import type { Faction } from '../../types/game';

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
  independent: 'INDEPENDENT',
  neutral: 'NEUTRAL',
};

export function MissionBoard() {
  const missions = useGameStore((s) => s.missions);
  // Subscribed so a bounty's pickup countdown ticks down in place.
  const tick = useGameStore((s) => s.clock.tick);
  const credits = useGameStore((s) => s.credits);
  const buyOutBounty = useGameStore((s) => s.buyOutBounty);
  const rating = usePlayerStore((s) => s.rating);
  const faction = usePlayerStore((s) => s.faction);
  const completedCount = usePlayerStore((s) => s.completedMissions.length);
  const acceptMission = useGameStore((s) => s.acceptMission);
  const dropActiveMission = useGameStore((s) => s.dropActiveMission);
  const negotiateMission = useGameStore((s) => s.negotiateMission);
  const activeMission = useGameStore((s) => s.activeMission);
  const openOrFocusApp = useGameStore((s) => s.openOrFocusApp);
  const pushToast = useUIStore((s) => s.pushToast);
  const requestDelivery = useUIStore((s) => s.requestDelivery);
  const loyalty = usePlotStore((s) => s.loyalty);
  const race = usePlotStore((s) => s.raceVars);
  // Which contract's negotiation asks are expanded (one at a time).
  const [negotiating, setNegotiating] = useState<string | null>(null);
  const askBriefing = useGameStore((s) => s.askBriefing);
  // Answers are shown for the session; what was ASKED persists on the contract.
  const [answers, setAnswers] = useState<Record<string, BriefingAnswer>>({});

  const doNegotiate = (id: string, choice: 'more' | 'half' | 'all') => {
    SoundEngine.uiClick();
    const landed = negotiateMission(id, choice);
    setNegotiating(null);
    const label = { more: 'More credits', half: 'Half up front', all: 'Full up front' }[choice];
    pushToast({
      kind: landed ? 'success' : 'info',
      title: landed ? 'TERMS AGREED' : 'HELD FIRM',
      body: landed
        ? `${label} — the employer folded. Reputation talks.`
        : `${label} — they wouldn't budge. Take it or leave it.`,
      ttl: 4000,
    });
  };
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
      <AppHeader title="Contracts">
        <HeaderPill tone="muted">
          {available.filter((m) => !m.bounty).length} OPEN · TIER {tier}
        </HeaderPill>
        {available.some((m) => m.bounty) && (
          <HeaderPill tone="danger">
            {available.filter((m) => m.bounty).length} ON YOU
          </HeaderPill>
        )}
      </AppHeader>

      {loyalty !== 0 && (
        <div className="text-[10px] tracking-widest text-muted border-b border-border px-1 pb-1 mb-1">
          SEASON ·{' '}
          <span className={loyalty === 1 ? 'text-primary' : ''}>
            CONTROL {race.backdoorControl}
          </span>{' '}
          ·{' '}
          <span className={loyalty === -1 ? 'text-primary' : ''}>
            PURGE {race.purgeProgress}
          </span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto pr-1">
        {available.length === 0 ? (
          <div className="text-muted italic mt-2">
            No contracts available at your rating. Take side jobs to climb.
          </div>
        ) : (
          available.map((m) => {
            const target = getServerById(m.targetServerId);
            const isActive = activeMission?.id === m.id;
            // A contract that is about YOU. Uplink posted these to the open
            // market when a host noticed a break-in; once one listing can be
            // about you, every other listing retroactively reads as somebody
            // else's bad night.
            const bounty = m.bounty;
            const bountyOpen = bounty && BountyEngine.isOpen(m);
            const toPickup = bounty ? BountyEngine.ticksToPickup(m, tick) : 0;
            if (bounty) {
              return (
                <div
                  key={m.id}
                  className="mb-2 p-2 border-2 border-danger bg-[#180a0e]"
                >
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="text-[10px] tracking-[0.28em] text-danger font-bold">
                      ⚠ THIS ONE IS ABOUT YOU
                    </span>
                    <span className="text-[9px] tracking-widest text-muted">
                      posted by {bounty.reportedById === 'gateway' ? 'a host' : (getServerById(bounty.reportedById)?.name ?? bounty.reportedById)}
                    </span>
                  </div>
                  <div className="text-danger leading-snug">{m.title}</div>
                  <div className="text-muted text-[10px] mt-1 leading-relaxed">
                    {m.description}
                  </div>
                  <div className="flex items-center justify-between gap-3 mt-2 flex-wrap">
                    <span className="text-[10px] tracking-widest">
                      {bounty.divertedTo ? (
                        <span className="text-primary">
                          ✓ DIVERTED — the evidence now points at {bounty.divertedTo}
                        </span>
                      ) : bounty.takenBy ? (
                        <span className="text-danger">
                          ◉ TAKEN BY {bounty.takenBy} — they are already walking your route
                        </span>
                      ) : (
                        <span className="text-trace-warm">
                          ◷ UNCLAIMED · somebody takes it in {toPickup}t
                        </span>
                      )}
                    </span>
                    <span className="text-danger">
                      ¢{m.reward.toLocaleString()} on your head
                    </span>
                  </div>
                  {bountyOpen && (
                    <div className="flex items-center justify-between gap-2 mt-1 flex-wrap">
                      <span className="text-[9px] text-muted tracking-widest">
                        still open: scrub or falsify that host's logs — or outbid them
                      </span>
                      <button
                        type="button"
                        disabled={credits < bounty.buyoutCost}
                        onClick={() => {
                          SoundEngine.uiClick();
                          const r = buyOutBounty(m.id);
                          if (!r.ok) {
                            pushToast({
                              kind: 'warning',
                              title: 'CANNOT BUY IT OUT',
                              body: `That listing costs ¢${r.cost.toLocaleString()} to take off the board.`,
                              ttl: 4000,
                            });
                          }
                        }}
                        className={[
                          'px-2 py-0.5 border text-[10px] tracking-widest',
                          credits >= bounty.buyoutCost
                            ? 'border-accent text-accent hover:bg-accent hover:text-background'
                            : 'border-border text-muted',
                        ].join(' ')}
                        title="Outbid the employer and take the contract off the board. The underground will notice you paid."
                      >
                        [BUY OUT ¢{bounty.buyoutCost.toLocaleString()}]
                      </button>
                    </div>
                  )}
                </div>
              );
            }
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
                      <SegmentMeter
                        value={m.securityLevel}
                        max={5}
                        tone={m.securityLevel >= 4 ? 'danger' : m.securityLevel >= 3 ? 'warn' : 'muted'}
                        segWidth={5}
                        height={7}
                        title={`Security level ${m.securityLevel} of 5`}
                      />
                      {m.contested && !m.accepted && (
                        <span
                          className="text-[9px] tracking-[0.2em] text-trace-warm"
                          title="Other operators go for this kind of job first. Likely — not certainly — contested."
                        >
                          ◈ CONTESTED
                        </span>
                      )}
                      {m.awaitingDelivery && (
                        <span className="text-[9px] tracking-[0.2em] text-vance">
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
                          // Straight to the reply, with the payload attached.
                          // This button used to only bring the mail window
                          // forward — which mail to open, and that REPLY was
                          // the next click, was left for the player to find.
                          requestDelivery(m.id);
                          openOrFocusApp('mail');
                        }}
                        title="Open the employer's mail with the reply composer ready."
                        className="px-2 py-0.5 border border-vance text-vance text-[10px] tracking-widest animate-pulse"
                      >
                        [DELIVER ✉]
                      </button>
                    ) : isActive ? (
                      <div className="flex flex-col items-end gap-1">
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
                        <button
                          type="button"
                          onClick={() => {
                            SoundEngine.uiClick();
                            dropActiveMission(m.id);
                          }}
                          title="Un-commit this contract — back to the open board."
                          className="px-2 py-0.5 border border-border text-muted hover:border-danger hover:text-danger text-[9px] tracking-widest"
                        >
                          [DROP]
                        </button>
                      </div>
                    ) : m.accepted ? (
                      <div className="flex flex-col items-end gap-1">
                        <span className="px-2 py-0.5 border border-border text-muted text-[10px] tracking-widest">
                          [ACCEPTED]
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            SoundEngine.uiClick();
                            dropActiveMission(m.id);
                          }}
                          title="Un-commit this contract — back to the open board."
                          className="px-2 py-0.5 border border-border text-muted hover:border-danger hover:text-danger text-[9px] tracking-widest"
                        >
                          [DROP]
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col items-end gap-1">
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
                        {m.negotiated ? (
                          <span className="text-muted text-[9px] tracking-widest">
                            NEGOTIATED
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              SoundEngine.uiClick();
                              setNegotiating(negotiating === m.id ? null : m.id);
                            }}
                            className="px-2 py-0.5 border border-vance text-vance hover:brightness-125 text-[9px] tracking-widest"
                          >
                            [NEGOTIATE ▸]
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {/* The three questions. Free, always available, and what your
                    standing buys is how straight the answer comes back — the
                    same rule the sensor and the Trace-Tracker follow. */}
                <div className="mt-2 flex flex-wrap gap-1.5 items-center">
                  <span className="text-muted text-[10px] tracking-widest">ASK:</span>
                  {BRIEFING_QUESTIONS.map((q) => {
                    const already = m.asked?.includes(q);
                    return (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          SoundEngine.keyThock();
                          const a = askBriefing(m.id, q);
                          if (a) setAnswers((prev) => ({ ...prev, [`${m.id}:${q}`]: a }));
                        }}
                        className={[
                          'px-2 py-0.5 border text-[9px] tracking-widest',
                          already
                            ? 'border-accent/50 text-accent'
                            : 'border-border text-muted hover:border-accent hover:text-accent',
                        ].join(' ')}
                      >
                        {already ? '✓ ' : ''}
                        {QUESTION_LABEL[q]}
                      </button>
                    );
                  })}
                </div>
                {BRIEFING_QUESTIONS.filter((q) => answers[`${m.id}:${q}`]).map((q) => {
                  const a = answers[`${m.id}:${q}`]!;
                  return (
                    <div
                      key={q}
                      className="mt-1 border-l-2 pl-2 text-[10px] leading-relaxed"
                      style={{
                        borderColor:
                          a.fidelity === 'refused'
                            ? 'rgb(var(--color-danger))'
                            : a.fidelity === 'hedged'
                              ? 'rgb(var(--color-trace-warm))'
                              : 'rgb(var(--color-primary))',
                      }}
                    >
                      <span className="text-muted tracking-widest">
                        {QUESTION_LABEL[q]}{' '}
                        <span
                          className={
                            a.fidelity === 'refused'
                              ? 'text-danger'
                              : a.fidelity === 'hedged'
                                ? 'text-trace-warm'
                                : 'text-primary'
                          }
                        >
                          · {a.fidelity}
                        </span>
                      </span>
                      <div className="text-text italic mt-0.5">{a.text}</div>
                    </div>
                  );
                })}
                {negotiating === m.id && !m.negotiated && (
                  <div className="mt-2 flex flex-wrap gap-2 border-t border-border pt-2">
                    <span className="text-muted text-[10px] tracking-widest self-center">
                      ASK FOR:
                    </span>
                    {(
                      [
                        ['more', 'MORE CREDITS'],
                        ['half', 'HALF UP FRONT'],
                        ['all', 'FULL UP FRONT'],
                      ] as const
                    ).map(([choice, label]) => (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => doNegotiate(m.id, choice)}
                        className="px-2 py-0.5 border border-vance text-vance hover:brightness-125 text-[10px] tracking-widest"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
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
