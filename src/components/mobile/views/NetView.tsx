import { useEffect, useMemo, useState } from 'react';
import { useNetworkStore } from '../../../store/networkStore';
import { useGameStore } from '../../../store/gameStore';
import { usePlayerStore } from '../../../store/playerStore';
import { useNemesisStore } from '../../../store/nemesisStore';
import { DiscoveryEngine } from '../../../engine/DiscoveryEngine';
import { BackdoorEngine } from '../../../engine/BackdoorEngine';
import {
  buildMobileServerList,
  type NetSort,
  type NetFilter,
  type MobileServerRow,
} from '../../../engine/NetListEngine';
import { SECTOR_META } from '../../../types/sector';
import { SoundEngine } from '../../../engine/SoundEngine';
import { getServerById } from '../../../data/servers';
import { RouteBar } from '../RouteBar';

const SORTS: NetSort[] = ['security', 'sector', 'name'];
const SORT_LABEL: Record<NetSort, string> = {
  security: 'SEC',
  sector: 'SECTOR',
  name: 'NAME',
};
const FILTERS: NetFilter[] = ['all', 'discovered', 'ghost'];
const FILTER_LABEL: Record<NetFilter, string> = {
  all: 'ALL',
  discovered: 'KNOWN',
  ghost: 'GHOST',
};

export function NetView() {
  const servers = useNetworkStore((s) => s.servers);
  const discovered = useNetworkStore((s) => s.discoveredServerIds);
  const route = useNetworkStore((s) => s.selectedRoute);
  const activeMissionTarget = useNetworkStore((s) => s.activeMissionTarget);
  const probe = useNetworkStore((s) => s.probe);
  const selectServer = useNetworkStore((s) => s.selectServer);
  const startProbe = useNetworkStore((s) => s.startProbe);
  const cancelProbe = useNetworkStore((s) => s.cancelProbe);
  const scannerLevel = usePlayerStore((s) => s.hardware.scanner);
  const histogram = useNemesisStore((s) => s.hopHistogram);

  const [sort, setSort] = useState<NetSort>('security');
  const [filter, setFilter] = useState<NetFilter>('all');

  const discoveredSet = useMemo(() => new Set(discovered), [discovered]);
  const scannerRange = useMemo(
    () => DiscoveryEngine.rangeForLevel(scannerLevel),
    [scannerLevel],
  );
  const ghosts = useMemo(
    () => DiscoveryEngine.computeGhosts(servers, discoveredSet, scannerRange),
    [servers, discoveredSet, scannerRange],
  );

  const rows = useMemo(
    () =>
      buildMobileServerList(servers, {
        discovered: discoveredSet,
        ghosts,
        histogram,
        activeMissionTarget,
        route,
        sort,
        filter,
      }),
    [servers, discoveredSet, ghosts, histogram, activeMissionTarget, route, sort, filter],
  );

  // Active-time probe ticker — accumulates only unpaused wall-clock time so the
  // ring moves while running and freezes with the clock (mirrors the NetMap).
  const isPaused = useGameStore((s) => s.clock.paused);
  const advanceProbe = useNetworkStore((s) => s.advanceProbe);
  useEffect(() => {
    if (!probe || isPaused) return;
    let last = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      advanceProbe(now - last);
      last = now;
    }, 120);
    return () => window.clearInterval(id);
  }, [probe, isPaused, advanceProbe]);

  const onRowTap = (row: MobileServerRow) => {
    SoundEngine.uiClick();
    if (row.state === 'ghost') {
      if (probe?.serverId === row.id) cancelProbe();
      else startProbe(row.id, useGameStore.getState().clock.tick);
      return;
    }
    selectServer(row.id);
  };

  return (
    <div className="h-full flex flex-col font-mono">
      {/* Header + scanner/discovery counters. */}
      <div className="flex-none flex items-center justify-between px-3 h-9 border-b border-border bg-surface/60">
        <span className="text-primary tracking-[0.2em] type-micro font-bold">
          NET // TARGETS
        </span>
        <span className="type-micro text-accent tracking-wider border border-border px-2 py-0.5">
          SCAN L{scannerLevel} · {discovered.length}K · {ghosts.size}G
        </span>
      </div>

      <RouteBar />

      {/* Sort / filter controls — one horizontally-scrollable strip so nothing
          clips on a narrow phone. */}
      <div className="flex-none flex items-center gap-2 px-3 py-2 border-b border-border overflow-x-auto whitespace-nowrap">
        <div className="flex items-center gap-1 shrink-0">
          <span className="type-micro text-muted mr-1">SORT</span>
          {SORTS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                SoundEngine.uiClick();
                setSort(s);
              }}
              className={[
                'tap h-8 px-2 border type-micro tracking-wider',
                sort === s
                  ? 'border-primary text-primary'
                  : 'border-border text-muted active:text-primary',
              ].join(' ')}
            >
              {SORT_LABEL[s]}
            </button>
          ))}
        </div>
        <span className="text-border shrink-0">|</span>
        <div className="flex items-center gap-1 shrink-0">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                SoundEngine.uiClick();
                setFilter(f);
              }}
              className={[
                'tap h-8 px-2 border type-micro tracking-wider',
                filter === f
                  ? 'border-accent text-accent'
                  : 'border-border text-muted active:text-accent',
              ].join(' ')}
            >
              {FILTER_LABEL[f]}
            </button>
          ))}
        </div>
      </div>

      {/* Target list. */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {rows.length === 0 ? (
          <div className="text-muted italic type-body p-6 text-center">
            Nothing in range. Raise your scanner or hack a node to grow the map.
          </div>
        ) : (
          rows.map((row) => (
            <ServerRow
              key={row.id}
              row={row}
              probingFrac={
                probe?.serverId === row.id
                  ? Math.min(
                      1,
                      Math.max(
                        0,
                        probe.elapsedMs / (probe.durationTicks * 500),
                      ),
                    )
                  : null
              }
              onTap={() => onRowTap(row)}
            />
          ))
        )}
      </div>
    </div>
  );
}

function ServerRow({
  row,
  probingFrac,
  onTap,
}: {
  row: MobileServerRow;
  probingFrac: number | null;
  onTap: () => void;
}) {
  const sector = SECTOR_META[row.sector];
  const isGhost = row.state === 'ghost';
  const currentTick = useGameStore((s) => s.clock.tick);
  const hasFoothold =
    !isGhost &&
    BackdoorEngine.isLive(getServerById(row.id)?.backdoor, currentTick);

  return (
    <button
      type="button"
      onClick={onTap}
      className={[
        'tap block w-full text-left px-3 py-2.5 border-b border-border border-l-2 active:bg-surface',
        row.inRoute
          ? 'border-l-primary bg-primary-ghost/20'
          : row.isTarget
            ? 'border-l-danger'
            : 'border-l-transparent',
        isGhost ? 'opacity-70' : '',
      ].join(' ')}
    >
      <div className="flex items-center gap-2">
        <span
          className="shrink-0 w-6 text-center type-data"
          style={{ color: isGhost ? '#5a6b62' : sector.accent }}
        >
          {isGhost ? '?' : sector.glyph}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={[
                'type-body truncate',
                isGhost ? 'text-muted' : row.inRoute ? 'text-primary' : 'text-text',
              ].join(' ')}
            >
              {row.name}
            </span>
            {row.isTarget && (
              <span className="type-micro text-danger tracking-widest shrink-0">
                ◎TGT
              </span>
            )}
            {row.monitored && (
              <span className="type-micro text-danger tracking-wider shrink-0">
                ◉
              </span>
            )}
            {hasFoothold && (
              <span className="type-micro text-primary tracking-wider shrink-0">
                ⌂
              </span>
            )}
            {row.hacked && !isGhost && (
              <span className="type-micro text-primary shrink-0">✓</span>
            )}
          </div>
          <div className="type-micro text-muted truncate">
            {row.ip} · {isGhost ? 'UNKNOWN' : sector.label}
          </div>
        </div>

        <div className="shrink-0 text-right">
          {isGhost ? (
            <span className="type-micro text-accent tracking-wider">
              {probingFrac !== null
                ? `PROBE ${Math.round(probingFrac * 100)}%`
                : 'PROBE ▸'}
            </span>
          ) : (
            <div className="flex flex-col items-end gap-0.5">
              <span className="type-micro text-accent tracking-widest">
                {'■'.repeat(row.securityLevel)}
                {'□'.repeat(5 - row.securityLevel)}
              </span>
              <span className="type-micro text-muted">
                {row.inRoute ? 'IN ROUTE' : 'PROXY ' + row.proxies}
              </span>
            </div>
          )}
        </div>
      </div>
    </button>
  );
}
