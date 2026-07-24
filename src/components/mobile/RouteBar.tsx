import { useNetworkStore } from '../../store/networkStore';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import {
  useNemesisStore,
  isHopMonitored,
  routeFamiliarityMultiplier,
} from '../../store/nemesisStore';
import { TraceEngine } from '../../engine/TraceEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import { getServerById } from '../../data/servers';
import { LoadoutPicker } from '../hacking/LoadoutPicker';
import { useLoadoutBudget } from '../hacking/useLoadoutBudget';

/**
 * The sticky bounce-route builder for the mobile NetView. Shows the current
 * route as tappable chips (tap = remove that hop + everything downstream), a
 * live trace-slowdown readout, and the CONNECT / PHISH / CLEAR actions. Drives
 * the exact same store surface as the desktop NetMap footer (startHack /
 * removeHop / clearRoute), so the loop is identical.
 */
export function RouteBar() {
  const route = useNetworkStore((s) => s.selectedRoute);
  const servers = useNetworkStore((s) => s.servers);
  const session = useNetworkStore((s) => s.session);
  const removeHop = useNetworkStore((s) => s.removeHop);
  const clearRoute = useNetworkStore((s) => s.clearRoute);
  const startHack = useNetworkStore((s) => s.startHack);
  const activeMission = useGameStore((s) => s.activeMission);
  const openPhishing = useUIStore((s) => s.openPhishing);
  const histogram = useNemesisStore((s) => s.hopHistogram);
  const currentTick = useGameStore((s) => s.clock.tick);

  const connected = !!session?.connected;
  const targetId = route[route.length - 1];
  const target = targetId ? getServerById(targetId) : null;
  // Live server (backdoor/hacked state) for the foothold-aware loadout picker.
  const liveTarget = targetId ? servers.find((s) => s.id === targetId) : null;
  const { overBudget } = useLoadoutBudget();
  const canConnect = route.length >= 2 && !connected && !overBudget;

  // Hops you have a way into — a live foothold OR a held credential — slow the
  // trace hard (account-on-hop). The same count `startHack` applies.
  const credentials = usePlayerStore((s) => s.credentials);
  const controlledHops = route
    .slice(1, -1)
    .filter((id) =>
      TraceEngine.hopControlled(
        servers.find((s) => s.id === id)?.backdoor,
        credentials.find((c) => c.serverId === id),
        currentTick,
      ),
    ).length;
  const mitigation = TraceEngine.routeMitigation(route.length, controlledHops);
  const familiarity = routeFamiliarityMultiplier(route, histogram);
  const netFactor = mitigation * familiarity;
  const monitoredCount = route.filter(
    (id) => id !== 'gateway' && isHopMonitored(id, histogram),
  ).length;

  const connect = () => {
    if (!canConnect) return;
    SoundEngine.uiClick();
    startHack(activeMission?.id ?? null, useGameStore.getState().clock.tick);
  };

  if (connected) return null;

  return (
    <div className="flex-none border-b border-border bg-surface/70 p-2.5">
      {route.length === 0 ? (
        <div className="type-micro text-muted tracking-wider text-center py-1">
          Tap a target below to start a bounce route.
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1 overflow-x-auto pb-2 -mx-0.5 px-0.5">
            {route.map((id, i) => {
              const s = getServerById(id);
              const isGateway = id === 'gateway';
              const isTail = i === route.length - 1;
              return (
                <div key={id} className="flex items-center gap-1 shrink-0">
                  {i > 0 && <span className="text-muted text-[10px]">›</span>}
                  <button
                    type="button"
                    disabled={isGateway}
                    onClick={() => {
                      if (isGateway) return;
                      SoundEngine.uiClick();
                      removeHop(id);
                    }}
                    className={[
                      'tap h-8 px-2 border type-micro tracking-wider whitespace-nowrap',
                      isGateway
                        ? 'border-border text-muted'
                        : isTail
                          ? 'border-primary text-primary active:bg-danger active:text-background active:border-danger'
                          : 'border-border text-accent active:bg-danger active:text-background active:border-danger',
                    ].join(' ')}
                    title={isGateway ? 'origin' : 'tap to remove'}
                  >
                    {isGateway ? 'gw' : (s?.name ?? id)}
                    {!isGateway && <span className="ml-1 opacity-60">✕</span>}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between mb-2 type-micro">
            <span className="text-muted tracking-wider">
              DEPTH {Math.max(0, route.length - 1)} · TRACE ×{netFactor.toFixed(2)}
              {controlledHops > 0 && (
                <span className="text-primary"> · ⌂ {controlledHops} held</span>
              )}
            </span>
            {monitoredCount > 0 && (
              <span className="text-danger tracking-wider">
                ◉ {monitoredCount} WATCHED
              </span>
            )}
          </div>

          {liveTarget && (
            <div className="mb-2">
              <LoadoutPicker target={liveTarget} />
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={connect}
              disabled={!canConnect}
              className={[
                'tap flex-1 h-12 border type-body tracking-[0.25em] uppercase',
                canConnect
                  ? 'border-primary text-primary glow-green active:bg-primary active:text-background'
                  : 'border-border text-muted',
              ].join(' ')}
            >
              Connect
            </button>
            {target && (
              <button
                type="button"
                onClick={() => {
                  SoundEngine.uiClick();
                  openPhishing(target.id);
                }}
                title="Social-engineer this target for credentials (no trace)"
                className="tap h-12 px-4 border border-accent/70 text-accent type-micro tracking-[0.2em] uppercase active:bg-accent active:text-background"
              >
                Phish
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                SoundEngine.uiClick();
                clearRoute();
              }}
              className="tap h-12 px-4 border border-border text-muted type-micro tracking-[0.2em] uppercase active:text-danger active:border-danger"
            >
              Clear
            </button>
          </div>
        </>
      )}
    </div>
  );
}
