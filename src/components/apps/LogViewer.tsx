import { useNetworkStore } from '../../store/networkStore';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { LogEngine } from '../../engine/LogEngine';
import { EmptyState } from '../ui/EmptyState';

/** tick → HH:MM:SS, matching the Taskbar clock (1 tick = 1 in-game minute). */
function stamp(tick: number): string {
  const total = tick * 60;
  const hh = Math.floor(total / 3600) % 24;
  const mm = Math.floor(total / 60) % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(hh)}:${pad(mm)}`;
}

/**
 * Reconnect-to-scrub console for the deferred access-log system. Lists every
 * host that still carries your unscrubbed footprints, whether each has been
 * noticed yet (and how long until it is), and the trace it will preload onto
 * your next breach. SCRUB wipes your prints from that host — do it before the
 * notice fires and there's no cost at all.
 */
/** Short badge + explanation per evidence kind. The top two rungs never list. */
const EVIDENCE_LABEL: Record<string, string> = {
  emptied: '◌ EMPTIED',
  blanked: '◌ GAP',
  closed: '· closed',
  sealed: '· sealed',
};
const EVIDENCE_NOTE: Record<string, string> = {
  emptied: 'the row is still there and any pursuer can read what is missing',
  blanked: 'an obviously deliberate blank space; a good pursuer recovers it',
  closed: 'the gap is closed — only an elite pursuer finds the seam',
  sealed: 'closed and re-timed; there is nothing left to find',
};

export function LogViewer() {
  const servers = useNetworkStore((s) => s.servers);
  const scrubServerLogs = useNetworkStore((s) => s.scrubServerLogs);
  const overwriteServerLogs = useNetworkStore((s) => s.overwriteServerLogs);
  const ownsLogForge = usePlayerStore((s) => !!s.hasSoftware('log_forge'));
  const tick = useGameStore((s) => s.clock.tick);
  const pushToast = useUIStore((s) => s.pushToast);
  const convictions = usePlayerStore((s) => s.convictions);
  const scrubConvictions = usePlayerStore((s) => s.scrubConvictions);

  // Hosts with at least one non-deleted log (player prints or seeded lore).
  const hosts = servers
    .map((s) => ({
      server: s,
      // Weakly-scrubbed prints stay listed: a cheap scrub leaves a gap the host
      // can still notice, so hiding it would hide the thing that matters.
      logs: s.logs.filter((l) => !l.deleted || LogEngine.leavesAnomaly(l.evidence)),
    }))
    .filter((h) => h.logs.length > 0);

  const dirtyCount = hosts.filter((h) =>
    h.logs.some((l) => l.player),
  ).length;

  const handleScrub = (serverId: string, name: string) => {
    SoundEngine.uiClick();
    scrubServerLogs(serverId);
    pushToast({
      kind: 'success',
      title: 'LOGS SCRUBBED',
      body: `Your footprints on ${name} are gone. Host no longer on alert.`,
      ttl: 3000,
    });
  };

  const handleOverwrite = (serverId: string, name: string) => {
    SoundEngine.uiClick();
    // If an active frame contract names this host, pin its innocent; otherwise a
    // plausible bogus decoy (still survives undelete + diverts a tracer).
    const framed = useGameStore.getState().frameDecoyFor(serverId);
    const decoy =
      framed ??
      `${41 + (serverId.length % 60)}.${(serverId.length * 7) % 254}.0.${serverId.length % 254}`;
    overwriteServerLogs(serverId, decoy);
    pushToast({
      kind: 'success',
      title: framed ? 'BLAME PINNED' : 'LOGS OVERWRITTEN',
      body: framed
        ? `Your prints on ${name} now point at the framed subject. Plant the matching conviction to close it.`
        : `Your prints on ${name} now point elsewhere. Survives an undelete — the blame is somebody else's.`,
      ttl: 4000,
    });
    // A frame's log key may now be satisfied — re-check completion.
    if (framed) {
      const frame = useGameStore
        .getState()
        .missions.find((m) => m.type === 'frame_user' && m.frameTarget?.crimeServerId === serverId);
      if (frame) useGameStore.getState().tryCompleteFrame(frame.id);
    }
  };

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <AppHeader title="Access-Log Scrubber">
        <HeaderPill tone={dirtyCount > 0 ? 'danger' : 'muted'}>
          {dirtyCount} host{dirtyCount === 1 ? '' : 's'} with your prints
        </HeaderPill>
      </AppHeader>

      <div className="flex-1 overflow-y-auto space-y-2">
        {convictions.length > 0 && (
          <div className="border border-danger p-2 bg-background flex items-center justify-between">
            <div className="text-danger">
              <div className="tracking-widest">⚖ YOUR CRIMINAL RECORD</div>
              <div className="text-muted text-[10px] mt-1">
                {convictions.length} conviction{convictions.length === 1 ? '' : 's'} on the Global
                Criminal Database. Scrub it before it hardens against you.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                SoundEngine.uiClick();
                scrubConvictions();
                pushToast({
                  kind: 'success',
                  title: 'RECORD SCRUBBED',
                  body: 'Your criminal record is wiped — for now.',
                  ttl: 3000,
                });
              }}
              className="px-2 py-0.5 border border-danger text-danger hover:brightness-125 text-[10px] tracking-widest"
            >
              [SCRUB RECORD]
            </button>
          </div>
        )}
        {hosts.length === 0 ? (
          <EmptyState
            glyph="logs"
            title="No prints on record"
            body="You're a ghost — for now. Bail out of a breach and the host keeps an access log; scrub it here before anyone notices."
            footnote="Once noticed, a log adds heat and preloads trace on every future breach of that host."
          />
        ) : (
          hosts.map(({ server, logs }) => {
            const preload = LogEngine.preloadFor(server.logs);
            const hasPrints = logs.some((l) => l.player);
            const noticed = logs.some((l) => l.player && l.noticed);
            return (
              <div
                key={server.id}
                className={[
                  'border p-2 bg-background',
                  noticed ? 'border-danger/60' : 'border-border',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="min-w-0">
                    <div className="text-primary truncate">{server.name}</div>
                    <div className="text-[10px] text-muted">
                      {server.ip} · sec {server.securityLevel}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {noticed && (
                      <span
                        className="px-1.5 py-0.5 border border-danger text-danger text-[9px] tracking-widest"
                        title="This host noticed your logs and preloads trace on every breach until you scrub."
                      >
                        ON ALERT · +{Math.round(preload)}% TRACE
                      </span>
                    )}
                    {hasPrints && (
                      <button
                        type="button"
                        onClick={() => handleScrub(server.id, server.name)}
                        className="px-2 py-0.5 border border-accent text-accent hover:bg-accent hover:text-background text-[10px] tracking-widest"
                      >
                        SCRUB
                      </button>
                    )}
                    {hasPrints && ownsLogForge && (
                      <button
                        type="button"
                        onClick={() => handleOverwrite(server.id, server.name)}
                        title="Overwrite the source instead of deleting — survives an elite pursuer's undelete and pins the blame on a decoy."
                        className="px-2 py-0.5 border border-[#e0a020] text-[#e0a020] hover:brightness-125 text-[10px] tracking-widest"
                      >
                        OVERWRITE
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-0.5">
                  {logs.map((l) => {
                    const pending =
                      l.player &&
                      !l.noticed &&
                      l.noticeAtTick !== undefined;
                    const untilNotice = pending
                      ? Math.max(0, (l.noticeAtTick ?? 0) - tick)
                      : 0;
                    return (
                      <div
                        key={l.id}
                        className="flex items-center justify-between gap-2 text-[10px]"
                      >
                        <span className="text-muted truncate">
                          <span className="text-muted/70">{stamp(l.timestamp)}</span>{' '}
                          <span className={l.player ? 'text-accent' : 'text-muted'}>
                            {l.sourceIp}
                          </span>{' '}
                          {l.action}
                        </span>
                        <span className="shrink-0 tracking-widest flex items-center gap-2">
                          {l.player && l.deleted && (
                            <span
                              className="text-trace-warm"
                              title={`Scrubbed, but not cleanly: ${EVIDENCE_NOTE[l.evidence ?? LogEngine.LEGACY_EVIDENCE]}`}
                            >
                              {EVIDENCE_LABEL[l.evidence ?? LogEngine.LEGACY_EVIDENCE]}
                            </span>
                          )}
                          {!l.player ? (
                            <span className="text-muted/60">foreign</span>
                          ) : l.noticed ? (
                            <span className="text-danger">NOTICED</span>
                          ) : (
                            <span className="text-muted">
                              T-{untilNotice}t
                            </span>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-border pt-2 mt-2 text-[10px] text-muted tracking-widest">
        Scrub before a print is NOTICED → no cost. After → heat's already spent,
        but scrubbing still clears the host's alert. A cheap scrubber leaves a gap
        the host can still spot, so a listed print marked{' '}
        <span className="text-trace-warm">◌ GAP</span> or{' '}
        <span className="text-trace-warm">◌ EMPTIED</span> is a delay, not an
        erasure — come back with a better tool and it upgrades.
      </div>
    </div>
  );
}
