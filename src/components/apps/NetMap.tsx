import { useEffect, useMemo, useRef, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { TraceEngine } from '../../engine/TraceEngine';
import { DiscoveryEngine } from '../../engine/DiscoveryEngine';
import { BackdoorEngine } from '../../engine/BackdoorEngine';
import { ArchetypeEngine } from '../../engine/ArchetypeEngine';
import { PhishingEngine } from '../../engine/PhishingEngine';
import { RequirementsEngine } from '../../engine/RequirementsEngine';
import { LoadoutEngine } from '../../engine/LoadoutEngine';
import { SECTOR_META } from '../../types/sector';
import { useNemesisStore, isHopMonitored } from '../../store/nemesisStore';
import { useUIStore } from '../../store/uiStore';
import type { ServerType, WorldServer } from '../../types/network';
import { WORLD_SERVERS } from '../../data/servers';
import { Sigil } from '../ui/Sigil';
import { generateSigil } from '../../engine/Sigil';

const TYPE_STYLE: Record<
  ServerType,
  { fill: string; stroke: string; label: string }
> = {
  gateway: { fill: '#0a1a0f', stroke: '#00ff88', label: 'GATEWAY' },
  isp: { fill: '#0a0c0f', stroke: '#2a3a4a', label: 'ISP' },
  academic: { fill: '#0a0f1a', stroke: '#00c8ff', label: 'ACAD' },
  corporate: { fill: '#0f0a0a', stroke: '#e0a020', label: 'CORP' },
  bank: { fill: '#0f0d08', stroke: '#ff8800', label: 'BANK' },
  government: { fill: '#140a0a', stroke: '#ff3355', label: 'GOV' },
  darknet: { fill: '#0a0a14', stroke: '#6644cc', label: 'DARK' },
  cloud: { fill: '#0a1218', stroke: '#7ec8ff', label: 'CLOUD' },
  iot: { fill: '#0f0e08', stroke: '#ffd24a', label: 'IOT' },
  exchange: { fill: '#0e0a18', stroke: '#b58cff', label: 'EXCH' },
  mesh: { fill: '#0a0f12', stroke: '#5ad6ff', label: 'MESH' },
};

// World bounds — large enough to hold every procgen cluster (cloud farm
// goes to y≈-340, deep mesh down to y≈1420, exchange ring east of x=1040).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const WORLD = { x: -240, y: -400, w: 1600, h: 1900 };
// Camera defaults to the hand-placed core box so first-boot UX is unchanged.
const CORE_BOX = { x: 0, y: 0, w: 960, h: 620 };
// Zoom limits — narrower viewBox = zoomed IN.
const MIN_W = 360;
const MAX_W = 2200;

export function NetMap() {
  const servers = useNetworkStore((s) => s.servers);
  const route = useNetworkStore((s) => s.selectedRoute);
  const session = useNetworkStore((s) => s.session);
  const trace = useNetworkStore((s) => s.trace);
  const hovered = useNetworkStore((s) => s.hoveredServerId);
  const activeMissionTarget = useNetworkStore((s) => s.activeMissionTarget);
  const hoverServer = useNetworkStore((s) => s.hoverServer);
  const selectServer = useNetworkStore((s) => s.selectServer);
  const clearRoute = useNetworkStore((s) => s.clearRoute);
  const startHack = useNetworkStore((s) => s.startHack);
  const npcs = useNetworkStore((s) => s.npcAgents);
  const activeMission = useGameStore((s) => s.activeMission);
  const openOrFocusApp = useGameStore((s) => s.openOrFocusApp);
  const openPhishing = useUIStore((s) => s.openPhishing);
  const discovered = useNetworkStore((s) => s.discoveredServerIds);
  const probe = useNetworkStore((s) => s.probe);
  // Read the live clock tick directly from gameStore — it's the source of
  // truth. networkStore.currentTick is a mirror that updates one set() later
  // and made the probe ring look frozen at 0%.
  const currentTick = useGameStore((s) => s.clock.tick);
  const isPaused = useGameStore((s) => s.clock.paused);
  const startProbe = useNetworkStore((s) => s.startProbe);
  const cancelProbe = useNetworkStore((s) => s.cancelProbe);
  const scannerLevel = usePlayerStore((s) => s.hardware.scanner);
  const hostility = useNemesisStore((s) => s.hostility);
  const nemesisContacted = useNemesisStore((s) => s.contacted);
  const hopHistogram = useNemesisStore((s) => s.hopHistogram);

  const discoveredSet = useMemo(() => new Set(discovered), [discovered]);
  const scannerRange = useMemo(
    () => DiscoveryEngine.rangeForLevel(scannerLevel),
    [scannerLevel],
  );
  const ghosts = useMemo(
    () => DiscoveryEngine.computeGhosts(servers, discoveredSet, scannerRange),
    [servers, discoveredSet, scannerRange],
  );

  const liveRoute = session?.connected ? session.bounceRoute : route;
  const traceParticleColor = trace.active ? '#ff3355' : '#00ff88';
  const hoveredServer = useMemo(
    () => servers.find((s) => s.id === hovered),
    [hovered, servers],
  );
  const target = liveRoute[liveRoute.length - 1];
  const targetServer = useMemo(
    () => servers.find((s) => s.id === target),
    [target, servers],
  );

  const serverById = useMemo(() => {
    const m = new Map<string, WorldServer>();
    servers.forEach((s) => m.set(s.id, s));
    return m;
  }, [servers]);

  const edges = useMemo(() => {
    const pairs = new Set<string>();
    const list: Array<{ a: WorldServer; b: WorldServer; key: string }> = [];
    servers.forEach((a) => {
      a.connections.forEach((bid) => {
        const b = serverById.get(bid);
        if (!b) return;
        const key = [a.id, b.id].sort().join('|');
        if (pairs.has(key)) return;
        pairs.add(key);
        list.push({ a, b, key });
      });
    });
    return list;
  }, [servers, serverById]);

  const routeEdges = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < liveRoute.length - 1; i++) {
      const a = liveRoute[i]!;
      const b = liveRoute[i + 1]!;
      set.add([a, b].sort().join('|'));
    }
    return set;
  }, [liveRoute]);

  const canConnect = route.length >= 2 && !session?.connected;
  const handleConnect = () => {
    if (!canConnect) return;
    SoundEngine.uiClick();
    const tick = useGameStore.getState().clock.tick;
    startHack(activeMission?.id ?? null, tick);
    openOrFocusApp('netmap');
  };

  // ── Probe progress ticker ──────────────────────────────────────────────
  // Wall-clock heartbeat while a probe is running. Drives the smooth visual
  // ring by accumulating only *active* (unpaused) time — the effect is torn
  // down whenever the game is paused, so the probe freezes with the clock and
  // resumes without swallowing the paused interval.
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

  // ── Camera (zoom/pan) ──────────────────────────────────────────────────
  const [cam, setCam] = useState(CORE_BOX);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    camX: number;
    camY: number;
  } | null>(null);

  // Re-fit the camera around the actual world bounds when procgen adds
  // a new cluster — keeps the user inside the visible map.
  const worldBounds = useMemo(() => {
    if (servers.length === 0) return CORE_BOX;
    const margin = 80;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    servers.forEach((s) => {
      if (s.x < minX) minX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.x > maxX) maxX = s.x;
      if (s.y > maxY) maxY = s.y;
    });
    return {
      x: minX - margin,
      y: minY - margin,
      w: maxX - minX + margin * 2,
      h: maxY - minY + margin * 2,
    };
  }, [servers]);

  const wheelEventHandler = (e: WheelEvent) => {
    if (!svgRef.current) return;
    e.preventDefault();
    const rect = svgRef.current.getBoundingClientRect();

    // Pinch-to-zoom on a trackpad, and Ctrl/Cmd + wheel on a mouse, arrive as
    // a wheel event with ctrlKey set. Everything else (plain wheel, two-finger
    // scroll) pans — the map convention touchpad users expect (Figma/Maps).
    if (e.ctrlKey || e.metaKey) {
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      // Gentle, magnitude-aware zoom. A light pinch nudges; the clamp keeps a
      // single mouse notch (deltaY≈100) from jumping more than ~1.3×.
      const d = Math.max(-40, Math.min(40, e.deltaY));
      const factor = Math.exp(d * 0.006);
      setCam((prev) => {
        const newW = Math.max(MIN_W, Math.min(MAX_W, prev.w * factor));
        const newH = newW * (prev.h / prev.w);
        // Anchor zoom under the cursor so the point under it stays put.
        const mouseSvgX = prev.x + (cx / rect.width) * prev.w;
        const mouseSvgY = prev.y + (cy / rect.height) * prev.h;
        const newX = mouseSvgX - (cx / rect.width) * newW;
        const newY = mouseSvgY - (cy / rect.height) * newH;
        return { x: newX, y: newY, w: newW, h: newH };
      });
      return;
    }

    // Two-finger scroll → pan in both axes. Map delta pixels to world units.
    setCam((prev) => ({
      ...prev,
      x: prev.x + (e.deltaX / rect.width) * prev.w,
      y: prev.y + (e.deltaY / rect.height) * prev.h,
    }));
  };

  // Native wheel listener (passive: false so we can preventDefault) — React's
  // synthetic onWheel doesn't allow non-passive.
  useEffect(() => {
    const node = svgRef.current;
    if (!node) return;
    node.addEventListener('wheel', wheelEventHandler, { passive: false });
    return () => node.removeEventListener('wheel', wheelEventHandler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A node is a clickable <g> with its own onClick; the empty canvas is the
  // grid rect (tagged) or the bare <svg>. Left-drag pans only over the canvas
  // so it never fights node selection.
  const isCanvasTarget = (t: EventTarget | null) =>
    t === svgRef.current ||
    (t instanceof Element && t.classList.contains('netmap-bg'));

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    // Pan on: middle button, shift+left (anywhere), or plain left on empty
    // canvas — the last one is the touchpad-friendly path (no middle button).
    const wantsPan =
      e.button === 1 ||
      (e.button === 0 && e.shiftKey) ||
      (e.button === 0 && isCanvasTarget(e.target));
    if (!wantsPan) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      camX: cam.x,
      camY: cam.y,
    };
  };
  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dx = ((e.clientX - drag.startX) / rect.width) * cam.w;
    const dy = ((e.clientY - drag.startY) / rect.height) * cam.h;
    setCam((prev) => ({ ...prev, x: drag.camX - dx, y: drag.camY - dy }));
  };
  const handleMouseUp = () => {
    dragRef.current = null;
  };

  // Currently unused but kept as the wiring API for future zoom buttons —
  // pointer-wheel zoom + drag-pan is already enough.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleZoomButton = (factor: number) => {
    SoundEngine.uiClick();
    setCam((prev) => {
      const newW = Math.max(MIN_W, Math.min(MAX_W, prev.w * factor));
      const newH = newW * (prev.h / prev.w);
      const cx = prev.x + prev.w / 2;
      const cy = prev.y + prev.h / 2;
      return { x: cx - newW / 2, y: cy - newH / 2, w: newW, h: newH };
    });
  };
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleResetCamera = () => {
    SoundEngine.uiClick();
    setCam(worldBounds);
  };

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <div className="flex items-center justify-between border-b border-border pb-2 mb-2">
        <div className="flex items-center gap-3">
          <span className="text-primary tracking-[0.2em]">NETMAP</span>
          <span className="text-muted text-[10px]">
            {discovered.length} known · {ghosts.size} ghost{ghosts.size === 1 ? '' : 's'} · {route.length} hop{route.length === 1 ? '' : 's'} in route
          </span>
          <span className="text-accent text-[9px] tracking-widest border border-border px-2 py-0.5">
            SCAN L{scannerLevel} · {scannerRange}-HOP
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleZoomButton(1 / 1.25)}
            className="text-[10px] text-muted hover:text-primary tracking-widest border border-border px-1.5"
            title="zoom in"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => handleZoomButton(1.25)}
            className="text-[10px] text-muted hover:text-primary tracking-widest border border-border px-1.5"
            title="zoom out"
          >
            −
          </button>
          <button
            type="button"
            onClick={handleResetCamera}
            className="text-[10px] text-muted hover:text-primary tracking-widest border border-border px-2"
            title="fit world"
          >
            FIT
          </button>
          <button
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              clearRoute();
            }}
            disabled={route.length === 0 || !!session?.connected}
            className="text-[10px] text-muted hover:text-danger disabled:opacity-30 tracking-widest"
          >
            [CLEAR ROUTE]
          </button>
        </div>
      </div>

      <div
        className="relative flex-1 border border-border overflow-hidden"
        style={{ background: '#080a0d', minHeight: 380 }}
      >
        <svg
          ref={svgRef}
          viewBox={`${cam.x} ${cam.y} ${cam.w} ${cam.h}`}
          preserveAspectRatio="xMidYMid meet"
          className="absolute inset-0 w-full h-full"
          style={{
            cursor: dragRef.current ? 'grabbing' : 'grab',
            touchAction: 'none',
          }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          <defs>
            <pattern
              id="grid"
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="#0d1117"
                strokeWidth="1"
              />
            </pattern>
            <filter id="node-glow">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="target-glow">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <rect
            className="netmap-bg"
            x={WORLD.x}
            y={WORLD.y}
            width={WORLD.w}
            height={WORLD.h}
            fill="url(#grid)"
          />

          {edges.map(({ a, b, key }) => {
            const aVisible = discoveredSet.has(a.id) || ghosts.has(a.id);
            const bVisible = discoveredSet.has(b.id) || ghosts.has(b.id);
            // Skip edges between two hidden nodes (fog of war stays opaque).
            if (!aVisible && !bVisible) return null;
            const isRoute = routeEdges.has(key);
            if (isRoute) {
              return (
                <line
                  key={key}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={trace.active ? '#ff3355' : '#00ff88'}
                  strokeWidth={2}
                  strokeDasharray="8 4"
                  style={{
                    animation: `dash-flow${trace.active ? '-reverse' : ''} 1s linear infinite`,
                  }}
                />
              );
            }
            // Edge touching a ghost = uncertain link — render very dim.
            const aDisc = discoveredSet.has(a.id);
            const bDisc = discoveredSet.has(b.id);
            const bothDiscovered = aDisc && bDisc;
            return (
              <line
                key={key}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={bothDiscovered ? '#1a2030' : '#0f1422'}
                strokeWidth={1}
                opacity={bothDiscovered ? 0.6 : 0.35}
                strokeDasharray={bothDiscovered ? undefined : '2 4'}
              />
            );
          })}

          {liveRoute.length > 1 &&
            liveRoute.slice(0, -1).map((id, i) => {
              const a = serverById.get(id);
              const b = serverById.get(liveRoute[i + 1]!);
              if (!a || !b) return null;
              const pathId = `route-${i}`;
              const direction = trace.active ? 'reverse' : 'normal';
              const particleCount = 6;
              return (
                <g key={`particles-${i}`}>
                  <path
                    id={pathId}
                    d={`M${a.x},${a.y} L${b.x},${b.y}`}
                    fill="none"
                  />
                  {Array.from({ length: particleCount }).map((_, p) => (
                    <circle key={p} r={2} fill={traceParticleColor} opacity={0.8}>
                      <animateMotion
                        dur="1.2s"
                        repeatCount="indefinite"
                        begin={`${(p / particleCount) * 1.2}s`}
                        keyPoints={direction === 'reverse' ? '1;0' : '0;1'}
                        keyTimes="0;1"
                      >
                        <mpath href={`#${pathId}`} />
                      </animateMotion>
                    </circle>
                  ))}
                </g>
              );
            })}

          {servers
            .filter(
              (s) => discoveredSet.has(s.id) || ghosts.has(s.id),
            )
            .map((s) => {
            const style = TYPE_STYLE[s.type];
            const sectorMeta = SECTOR_META[s.sector];
            const isHovered = s.id === hovered;
            const isInRoute = liveRoute.includes(s.id);
            const isTarget = s.id === activeMissionTarget;
            const hackedRing = s.hacked && !isInRoute;
            const isGhost = !discoveredSet.has(s.id);
            const isProbing = probe?.serverId === s.id;
            // Worn hop the FSB has fingerprinted — routing through it speeds
            // the trace (see routeFamiliarityMultiplier). Telegraph it so the
            // route stays a spatial decision, not a memorised path.
            const monitored = !isGhost && isHopMonitored(s.id, hopHistogram);
            // A live foothold from a prior breach — re-entry skips the
            // front-door bypass while it lasts. Telegraph it so the player
            // knows which boxes are still warm.
            const hasFoothold =
              !isGhost && BackdoorEngine.isLive(s.backdoor, currentTick);
            // Hardening telegraph — compare current proxies/pwStrength against
            // the baseline so the player sees which servers have got tougher.
            const baseline = WORLD_SERVERS.find((b) => b.id === s.id);
            const reinforced =
              baseline &&
              (s.proxies > baseline.proxies ||
                s.passwordStrength > baseline.passwordStrength ||
                s.securityLevel > baseline.securityLevel);
            // Sector accent overrides the type stroke when the sector has
            // its own colour identity (everything except 'core').
            const baseStroke =
              s.sector === 'core' ? style.stroke : sectorMeta.accent;
            const stroke = isInRoute ? '#00ff88' : baseStroke;
            const strokeWidth = isInRoute ? 2 : isHovered ? 1.8 : 1;
            const filter =
              isInRoute || isTarget ? 'url(#node-glow)' : undefined;

            const handleClick = () => {
              SoundEngine.uiClick();
              if (isGhost) {
                if (isProbing) cancelProbe();
                else startProbe(s.id, currentTick);
                return;
              }
              selectServer(s.id);
            };

            return (
              <g
                key={s.id}
                style={{ cursor: 'pointer', opacity: isGhost ? 0.55 : 1 }}
                onMouseEnter={() => hoverServer(s.id)}
                onMouseLeave={() => hoverServer(null)}
                onClick={handleClick}
              >
                {isTarget && (
                  <text
                    x={s.x}
                    y={s.y - 28}
                    fontSize="9"
                    fill="#ff3355"
                    textAnchor="middle"
                    className="glow-text-red"
                    style={{ fontFamily: 'JetBrains Mono', letterSpacing: 2 }}
                  >
                    [ TARGET ]
                  </text>
                )}
                {reinforced && !isGhost && baseline && (
                  <g>
                    <text
                      x={s.x + 32}
                      y={s.y - 20}
                      fontSize="9"
                      fill="#ffaa00"
                      textAnchor="middle"
                      style={{ fontFamily: 'JetBrains Mono' }}
                    >
                      ✚
                      <title>
                        REINFORCED · proxies {baseline.proxies}→{s.proxies} ·
                        password {baseline.passwordStrength}→{s.passwordStrength} · sec {baseline.securityLevel}→{s.securityLevel}
                      </title>
                    </text>
                    {/* Faint pulse so the eye picks it up. */}
                    <circle
                      cx={s.x + 32}
                      cy={s.y - 21}
                      r={5}
                      fill="none"
                      stroke="#ffaa00"
                      strokeWidth={1}
                      opacity={0.5}
                    >
                      <animate
                        attributeName="r"
                        values="3;9;3"
                        dur="2.2s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.5;0;0.5"
                        dur="2.2s"
                        repeatCount="indefinite"
                      />
                    </circle>
                  </g>
                )}
                {monitored && (
                  <g>
                    <text
                      x={s.x - 32}
                      y={s.y - 20}
                      fontSize="8"
                      fill="#ff3355"
                      textAnchor="middle"
                      style={{ fontFamily: 'JetBrains Mono', letterSpacing: 1 }}
                    >
                      ◉ WATCHED
                      <title>
                        MONITORED HOP · used {hopHistogram[s.id]} times · routing
                        through here speeds the trace. Vary your route.
                      </title>
                    </text>
                    <circle
                      cx={s.x - 41}
                      cy={s.y - 21}
                      r={4}
                      fill="none"
                      stroke="#ff3355"
                      strokeWidth={1}
                      opacity={0.5}
                    >
                      <animate
                        attributeName="r"
                        values="3;7;3"
                        dur="1.8s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.6;0;0.6"
                        dur="1.8s"
                        repeatCount="indefinite"
                      />
                    </circle>
                  </g>
                )}
                {hasFoothold && (
                  <g>
                    <text
                      x={s.x - 30}
                      y={s.y + 30}
                      fontSize="8"
                      fill="#00ff88"
                      textAnchor="middle"
                      style={{ fontFamily: 'JetBrains Mono', letterSpacing: 1 }}
                    >
                      ⌂ FOOTHOLD
                      <title>
                        FOOTHOLD ACTIVE · you're still inside · re-entry skips
                        the proxy + password bypass for{' '}
                        {BackdoorEngine.remainingTicks(s.backdoor, currentTick)}t.
                        Scrub your logs here to keep it — a noticed footprint
                        closes it.
                      </title>
                    </text>
                  </g>
                )}
                {isProbing && probe && (() => {
                  // Visual progress runs on accumulated *active* time, so the
                  // ring stays smooth while running and freezes the instant
                  // the game clock is paused.
                  const totalMs = probe.durationTicks * 500;
                  const frac = Math.min(
                    1,
                    Math.max(0, probe.elapsedMs / totalMs),
                  );
                  const r = 50;
                  const c = 2 * Math.PI * r;
                  return (
                    <g>
                      <circle
                        cx={s.x}
                        cy={s.y}
                        r={r}
                        fill="none"
                        stroke="#00c8ff"
                        strokeWidth={1.6}
                        strokeDasharray={`${c * frac} ${c - c * frac}`}
                        transform={`rotate(-90 ${s.x} ${s.y})`}
                        opacity={0.9}
                      />
                      <text
                        x={s.x}
                        y={s.y - 28}
                        fontSize="8"
                        fill={isPaused ? '#ffaa00' : '#00c8ff'}
                        textAnchor="middle"
                        style={{ fontFamily: 'JetBrains Mono', letterSpacing: 2 }}
                      >
                        {isPaused
                          ? `PROBE PAUSED ${Math.round(frac * 100)}%`
                          : `PROBING ${Math.round(frac * 100)}%`}
                      </text>
                    </g>
                  );
                })()}
                <rect
                  x={s.x - 45}
                  y={s.y - 18}
                  width={90}
                  height={36}
                  fill={style.fill}
                  stroke={stroke}
                  strokeDasharray={isGhost ? '4 3' : undefined}
                  strokeWidth={strokeWidth}
                  filter={filter}
                />
                <text
                  x={s.x}
                  y={s.y - 3}
                  fontSize="9"
                  fill={stroke}
                  textAnchor="middle"
                  style={{ fontFamily: 'JetBrains Mono', fontWeight: 600 }}
                >
                  {isGhost
                    ? '???'
                    : s.name.length > 17
                      ? s.name.slice(0, 16) + '…'
                      : s.name}
                </text>
                <text
                  x={s.x}
                  y={s.y + 9}
                  fontSize="8"
                  fill="#4a5568"
                  textAnchor="middle"
                  style={{ fontFamily: 'JetBrains Mono' }}
                >
                  {isGhost ? '?.?.?.?' : s.ip}
                </text>
                {Array.from({ length: 5 }).map((_, i) => (
                  <rect
                    key={i}
                    x={s.x + 30 - i * 5}
                    y={s.y + 14}
                    width={4}
                    height={2.4}
                    fill={i < s.securityLevel ? stroke : '#1e2430'}
                  />
                ))}
                {/* Per-server sigil badge — type-legible at map scale. Sits
                    just left of the node card. Ghosts get a masked placeholder
                    (no real sigil) so probing still reveals identity. */}
                {isGhost ? (
                  <g opacity={0.5}>
                    <polygon
                      points={[
                        [s.x - 62, s.y - 11],
                        [s.x - 51, s.y - 11],
                        [s.x - 45, s.y],
                        [s.x - 51, s.y + 11],
                        [s.x - 62, s.y + 11],
                        [s.x - 68, s.y],
                      ]
                        .map((p) => p.join(','))
                        .join(' ')}
                      fill="none"
                      stroke={baseStroke}
                      strokeWidth={1}
                      strokeDasharray="3 2"
                    />
                    <text
                      x={s.x - 56}
                      y={s.y + 3.5}
                      fontSize="10"
                      fill={baseStroke}
                      textAnchor="middle"
                      style={{ fontFamily: 'JetBrains Mono', fontWeight: 700 }}
                    >
                      ?
                    </text>
                  </g>
                ) : (
                  <svg
                    x={s.x - 68}
                    y={s.y - 13}
                    width={26}
                    height={26}
                    viewBox="0 0 48 48"
                    style={{ overflow: 'visible' }}
                  >
                    <Sigil
                      sigil={generateSigil({
                        id: s.id,
                        type: s.type,
                        securityLevel: s.securityLevel,
                        owner: s.owner,
                        breached: s.hacked,
                        hardened: !!reinforced,
                      })}
                      size={48}
                    />
                  </svg>
                )}
                {/* Tiny "hacked" tick mark — owned access persists visually. */}
                {hackedRing && (
                  <circle
                    cx={s.x + 38}
                    cy={s.y - 14}
                    r={3}
                    fill="#00ff88"
                    opacity={0.85}
                  />
                )}
              </g>
            );
          })}

          {trace.active && liveRoute.length > 1 && (() => {
            // Investigator dot crawls *backwards* through the bounce route
            // — from target toward gateway — at trace.progress.
            const traceNodeId = TraceEngine.getCurrentTraceNode(
              liveRoute,
              session?.logsCleaned ?? [],
              trace.progress,
            );
            const idx = traceNodeId
              ? liveRoute.indexOf(traceNodeId)
              : liveRoute.length - 1;
            if (idx <= 0) return null;
            // Segment offset between idx-1 and idx, fractional progress eased.
            const segCount = liveRoute.length - 1;
            const localT = (trace.progress / 100) * segCount;
            const segIdx = Math.min(segCount - 1, Math.floor(localT));
            const segFrac = localT - segIdx;
            const fromIdx = liveRoute.length - 1 - segIdx;
            const toIdx = fromIdx - 1;
            const from = serverById.get(liveRoute[fromIdx]!);
            const to = serverById.get(liveRoute[toIdx]!);
            if (!from || !to) return null;
            const px = from.x + (to.x - from.x) * segFrac;
            const py = from.y + (to.y - from.y) * segFrac;
            return (
              <g>
                <circle cx={px} cy={py} r={7} fill="#ff3355" opacity={0.95}>
                  <title>INVESTIGATOR — tracing your hops</title>
                </circle>
                <circle
                  cx={px}
                  cy={py}
                  r={12}
                  fill="none"
                  stroke="#ff3355"
                  strokeWidth={1.5}
                  opacity={0.5}
                >
                  <animate
                    attributeName="r"
                    values="7;18;7"
                    dur="1.4s"
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="opacity"
                    values="0.5;0;0.5"
                    dur="1.4s"
                    repeatCount="indefinite"
                  />
                </circle>
              </g>
            );
          })()}

          {npcs.map((npc, i) => {
            const a = serverById.get(npc.currentNodeId);
            const b = serverById.get(npc.targetNodeId);
            if (!a || !b) return null;
            // Hide NPCs that move through fog — only show drift between nodes
            // the player has at least sensed as ghosts.
            const aSeen = discoveredSet.has(a.id) || ghosts.has(a.id);
            const bSeen = discoveredSet.has(b.id) || ghosts.has(b.id);
            if (!aSeen || !bSeen) return null;
            const px = a.x + (b.x - a.x) * npc.progress;
            const py = a.y + (b.y - a.y) * npc.progress;
            // GHOST_7 haunt — after nemesis is contacted + hostility ≥ 40
            // the first NPC gets a red pulse ring to telegraph she's near.
            const haunted = nemesisContacted && hostility >= 40 && i === 1;
            return (
              <g key={npc.id}>
                <circle
                  cx={px}
                  cy={py}
                  r={4}
                  fill={haunted ? '#ff3355' : npc.color}
                  opacity={0.85}
                >
                  <title>
                    {haunted
                      ? `${npc.handle} — GHOST_7 signature on this node`
                      : `${npc.handle} — drifting between known nodes`}
                  </title>
                </circle>
                <circle
                  cx={px}
                  cy={py}
                  r={7}
                  fill="none"
                  stroke={haunted ? '#ff3355' : npc.color}
                  strokeWidth="1"
                  opacity={haunted ? 0.6 : 0.3}
                >
                  <animate
                    attributeName="r"
                    values={haunted ? '4;14;4' : '4;9;4'}
                    dur={haunted ? '1.2s' : '2s'}
                    repeatCount="indefinite"
                  />
                </circle>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2 shrink-0 h-[64px] border border-border bg-background px-2 flex flex-col justify-center overflow-hidden">
        {session?.connected ? (
          <SessionStatus />
        ) : hoveredServer ? (
          <ServerInfo
            server={hoveredServer}
            isGhost={!discoveredSet.has(hoveredServer.id) && ghosts.has(hoveredServer.id)}
            isProbing={probe?.serverId === hoveredServer.id}
          />
        ) : targetServer && route.length >= 2 ? (
          <RouteSummary
            target={targetServer}
            route={route}
            canConnect={canConnect}
            onConnect={handleConnect}
            onPhish={() => {
              SoundEngine.uiClick();
              openPhishing(targetServer.id);
            }}
          />
        ) : route.length === 1 ? (
          <div className="flex items-center justify-between text-[11px]">
            <div>
              <span className="text-muted">ROUTE</span>{' '}
              <span className="text-primary tracking-widest">
                gateway → 1 hop
              </span>
            </div>
            <div className="text-accent tracking-widest text-[10px] animate-pulse">
              click one more node to enable [ CONNECT ]
            </div>
          </div>
        ) : (
          <div className="text-muted text-[11px] tracking-widest">
            click a known node to start a bounce route · click a [?] ghost to
            probe it · drag empty space or two-finger scroll to pan · pinch or
            ctrl+scroll to zoom
          </div>
        )}
      </div>
    </div>
  );
}

function ServerInfo({
  server,
  isGhost,
  isProbing,
}: {
  server: WorldServer;
  isGhost: boolean;
  isProbing: boolean;
}) {
  if (isGhost) {
    return (
      <div className="flex items-center justify-between text-[11px]">
        <div>
          <span className="text-accent tracking-widest">UNKNOWN NODE</span>
          <span className="text-muted ml-2">?.?.?.?</span>
          <span className="ml-3 text-[10px] tracking-widest text-muted">
            ◎ sensed by scanner
          </span>
        </div>
        <div className="text-[10px] text-accent tracking-widest">
          {isProbing ? 'PROBE IN PROGRESS · click to cancel' : 'click to PROBE → reveal'}
        </div>
      </div>
    );
  }
  const baseline = WORLD_SERVERS.find((b) => b.id === server.id);
  const reinforced =
    baseline &&
    (server.proxies > baseline.proxies ||
      server.passwordStrength > baseline.passwordStrength ||
      server.securityLevel > baseline.securityLevel);
  return (
    <div className="flex items-center justify-between text-[11px]">
      <div className="flex items-center gap-3">
        {/* Hero sigil — larger, hand-drawn identity of the hovered node. */}
        <span className="shrink-0 border border-border p-0.5 bg-background">
          <Sigil
            sigil={generateSigil({
              id: server.id,
              type: server.type,
              securityLevel: server.securityLevel,
              owner: server.owner,
              breached: server.hacked,
              hardened: !!reinforced,
            })}
            size={44}
          />
        </span>
        <div>
          <div>
            <span className="text-primary tracking-widest">{server.name}</span>
            <span className="text-muted ml-2">{server.ip}</span>
          </div>
          <span
            className="text-[10px] tracking-widest"
            style={{ color: SECTOR_META[server.sector].accent }}
          >
            {SECTOR_META[server.sector].glyph} {SECTOR_META[server.sector].label}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-4 text-muted text-[10px]">
        <span>
          SEC{' '}
          <span className="text-accent tracking-widest">
            {'■'.repeat(server.securityLevel)}
            {'□'.repeat(5 - server.securityLevel)}
          </span>
        </span>
        <span>
          PROXY{' '}
          <span className="text-accent tracking-widest">
            {'●'.repeat(server.proxies)}
            {'○'.repeat(5 - server.proxies)}
          </span>
        </span>
        <span className="uppercase">{server.owner}</span>
      </div>
    </div>
  );
}

function RouteSummary({
  target,
  route,
  canConnect,
  onConnect,
  onPhish,
}: {
  target: WorldServer;
  route: string[];
  canConnect: boolean;
  onConnect: () => void;
  onPhish: () => void;
}) {
  // Intel is uncertain until you invest — a fresh scan only hints, and it
  // sharpens with scanner level, phishing the maintainer, or having breached it.
  // Phished intel is the sharpest but perishable — it rotates on a T-minus.
  const scannerLevel = usePlayerStore((s) => s.hardware.scanner);
  const currentTick = useNetworkStore((s) => s.currentTick);
  const cred = usePlayerStore((s) =>
    s.credentials.find((c) => c.serverId === target.id),
  );
  const phished = !!cred && PhishingEngine.credentialFresh(cred, currentTick);
  const intelTminus =
    phished && cred?.rotatesAtTick != null
      ? Math.max(0, cred.rotatesAtTick - currentTick)
      : null;
  const confidence = ArchetypeEngine.reconConfidence({
    scannerLevel,
    phished,
    breached: target.hacked,
  });

  // Loadout: pick which tools to bring, up to the gateway's slot cap. "Bring
  // everything" is no longer free — the archetype is a question with a price.
  const software = usePlayerStore((s) => s.software);
  const hardware = usePlayerStore((s) => s.hardware);
  const pendingLoadout = usePlayerStore((s) => s.pendingLoadout);
  const setPendingLoadout = usePlayerStore((s) => s.setPendingLoadout);
  const defaultLoadout = usePlayerStore((s) => s.defaultLoadout);
  const usableTools = useMemo(
    () => software.filter((sw) => RequirementsEngine.canRun(sw, hardware)),
    [software, hardware],
  );
  const cap = LoadoutEngine.capFor(hardware);
  // Default the kit the first time the connect panel appears with none chosen.
  useEffect(() => {
    if (pendingLoadout === null) setPendingLoadout(defaultLoadout());
  }, [pendingLoadout, setPendingLoadout, defaultLoadout]);
  const selected = pendingLoadout ?? [];
  const slotsUsed = selected.length;
  const overBudget = slotsUsed > cap;
  const toggleTool = (sw: (typeof usableTools)[number]) => {
    const has = selected.some((l) => l.toolId === sw.id);
    setPendingLoadout(
      has
        ? selected.filter((l) => l.toolId !== sw.id)
        : [...selected, { category: sw.category, toolId: sw.id }],
    );
  };
  const reconTone =
    confidence === 'high'
      ? 'text-primary/80'
      : confidence === 'medium'
        ? 'text-accent/80'
        : 'text-muted';
  return (
    <div className="flex flex-col gap-1 text-[11px]">
      <div className="flex items-center justify-between">
      <div>
        <span className="text-muted">TARGET</span>{' '}
        <span className="text-primary tracking-widest">{target.name}</span>
        <span className="text-muted ml-2">{target.ip}</span>
        <span className="text-muted ml-3">
          via {route.length - 1} hop{route.length - 1 === 1 ? '' : 's'}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onPhish}
          title="Social-engineer this target's staff for credentials (no trace)"
          className="px-3 py-1 text-[11px] tracking-[0.3em] uppercase border border-accent/70 text-accent hover:bg-accent hover:text-background"
        >
          [ PHISH ]
        </button>
        <button
          type="button"
          onClick={onConnect}
          disabled={!canConnect || overBudget}
          title={overBudget ? `Over slot budget — drop a tool (${slotsUsed}/${cap})` : undefined}
          className={[
            'px-4 py-1 text-[11px] tracking-[0.3em] uppercase border',
            canConnect && !overBudget
              ? 'border-primary text-primary glow-green hover:bg-primary hover:text-background'
              : 'border-border text-muted',
          ].join(' ')}
        >
          [ CONNECT ]
        </button>
      </div>
      </div>
      {/* Recon dossier — graded by how much you've scouted. Low confidence hints;
          invest (scan/phish/breach) to sharpen it into an actionable read. */}
      <div className="text-[10px] border-l-2 border-accent/60 bg-accent/5 pl-2 pr-1 py-1">
        <span className="text-accent tracking-widest">◈ RECON</span>{' '}
        <span className="text-muted">[{confidence.toUpperCase()}]</span>{' '}
        <span className={reconTone}>
          {ArchetypeEngine.reconLineAt(target, confidence)}
        </span>
        {intelTminus != null && (
          <span className="text-[#e0a020] ml-1" title="Phished credentials rotate — use them before they go cold">
            · intel ~{intelTminus}t
          </span>
        )}
      </div>
      {/* Loadout — bring your kit within the gateway's slot cap. Answering the
          archetype (which tools to bring) now costs a slot. */}
      {usableTools.length > 0 && (
        <div className="text-[10px]">
          <span className="text-muted tracking-widest">LOADOUT </span>
          <span className={overBudget ? 'text-danger' : 'text-accent'}>
            {slotsUsed}/{cap}
          </span>
          {overBudget && <span className="text-danger"> · drop a tool</span>}
          <div className="flex flex-wrap gap-1 mt-1">
            {usableTools.map((sw) => {
              const on = selected.some((l) => l.toolId === sw.id);
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => toggleTool(sw)}
                  title={`${sw.category} · v${sw.version}`}
                  className={[
                    'px-1.5 py-0.5 border tracking-wide',
                    on
                      ? 'border-primary text-primary bg-primary/10'
                      : 'border-border text-muted hover:border-muted',
                  ].join(' ')}
                >
                  {on ? '▣ ' : '□ '}
                  {sw.name} v{sw.version}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function SessionStatus() {
  const session = useNetworkStore((s) => s.session)!;
  return (
    <div className="text-[11px]">
      <div className="flex items-center justify-between">
        <span className="text-danger tracking-widest">
          ⟁ ACTIVE CONNECTION · PHASE: {session.phase.toUpperCase()}
        </span>
        <span className="text-muted">
          TRACE {Math.round(session.traceProgress)}%
        </span>
      </div>
      <div className="h-1 mt-1 bg-background border border-border overflow-hidden">
        <div
          className="h-full bg-danger"
          style={{
            width: `${Math.round(session.traceProgress)}%`,
            transition: 'width 0.4s linear',
          }}
        />
      </div>
    </div>
  );
}
