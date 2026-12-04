import { useEffect, useMemo, useRef, useState } from 'react';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { useNetworkStore } from '../../store/networkStore';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { TraceEngine } from '../../engine/TraceEngine';
import { TraceReadout } from '../../engine/TraceReadout';
import { CardEngine } from '../../engine/CardEngine';
import { DiscoveryEngine } from '../../engine/DiscoveryEngine';
import { BackdoorEngine } from '../../engine/BackdoorEngine';
import * as AgentEngine from '../../engine/AgentEngine';
import * as SensorEngine from '../../engine/SensorEngine';
import { ArchetypeEngine } from '../../engine/ArchetypeEngine';
import { ReconEngine } from '../../engine/ReconEngine';
import { PhishingEngine } from '../../engine/PhishingEngine';
import { ColdEngine, IMAGE_PULL_HEAT } from '../../engine/ColdEngine';
import { screenToWorld, worldUnitsPerPx } from './netmapView';
import { LoadoutPicker } from '../hacking/LoadoutPicker';
import { useLoadoutBudget } from '../hacking/useLoadoutBudget';
import { SECTOR_META } from '../../types/sector';
import {
  useNemesisStore,
  isHopMonitored,
  hopWear,
  linkWear,
  hopTracePenalty,
  routeFamiliarityMultiplier,
  MONITOR_THRESHOLD,
} from '../../store/nemesisStore';
import { useUIStore } from '../../store/uiStore';
import type { NpcAgent, ServerType, WorldServer } from '../../types/network';
import { WORLD_SERVERS } from '../../data/servers';
import { Sigil } from '../ui/Sigil';
import { generateSigil } from '../../engine/Sigil';

const TYPE_STYLE: Record<
  ServerType,
  { fill: string; stroke: string; label: string }
> = {
  gateway: { fill: '#0a1a0f', stroke: 'rgb(var(--color-primary))', label: 'GATEWAY' },
  // ISP relays used to be #2a3a4a — so dark the card read as switched off.
  isp: { fill: '#0b1017', stroke: '#7d94ad', label: 'ISP' },
  academic: { fill: '#0a0f1a', stroke: 'rgb(var(--color-accent))', label: 'ACAD' },
  corporate: { fill: '#0f0a0a', stroke: 'rgb(var(--color-vance))', label: 'CORP' },
  bank: { fill: '#0f0d08', stroke: '#ff8800', label: 'BANK' },
  government: { fill: '#140a0a', stroke: '#ff3355', label: 'GOV' },
  darknet: { fill: '#0b0a16', stroke: '#8b6bff', label: 'DARK' },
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

const MONO = "'JetBrains Mono', 'Fira Code', monospace";

/** Travel (screen px) before a press on a node counts as a drag, not a click. */
const NODE_DRAG_THRESHOLD_PX = 4;

// ── Node card geometry (world units) ────────────────────────────────────────
// The card is a mini OS window: icon + title row on top, body with IP and a
// segmented security bar below. Width stays under the 120-unit minimum spacing
// of the hand-placed map (and height under the 40-unit minimum row gap) so
// neighbouring cards never collide — the sigil used to hang outside the box on
// the left and ran straight through the link lines.
const CARD_W = 112;
const CARD_H = 40;
const CARD_X = -CARD_W / 2;
const CARD_Y = -CARD_H / 2;
const PAD = 5;
/** Full-height icon column on the left of the card. */
const ICON_COL = 30;
const SIGIL_BOX = 26;
const SIGIL_X = CARD_X + (ICON_COL - SIGIL_BOX) / 2;
/** Text column starts right of the icon column. */
const TEXT_X = CARD_X + ICON_COL + 4;
/** Title row bottom / body divider. */
const DIVIDER_Y = 0;
/** Longest name that fits the title row before the ellipsis. */
const NAME_MAX = 16;
const NAME_SIZE = 7.5;

function clipName(name: string): string {
  if (name.length <= NAME_MAX) return name;
  return name.slice(0, NAME_MAX - 1).trimEnd() + '…';
}

/**
 * Small bordered label used for TARGET / WATCHED / FOOTHOLD / HARDENED.
 * Chips replace the old free-floating glyphs that drifted over neighbouring
 * nodes at ±32 offsets. Width is derived from the label so rows can be packed.
 */
function chipWidth(label: string): number {
  return label.length * 4.3 + 9;
}

// ── Wear heat ───────────────────────────────────────────────────────────────
// Reusing the same bounce hops gets them fingerprinted, which speeds the trace
// (see nemesisStore.routeFamiliarityMultiplier). That used to be invisible
// until a hop crossed the threshold and flipped to ◉ WATCHED. Heat makes the
// wear readable while it builds, so route variation is a decision you can see.
const HEAT_WARM = [255, 170, 0] as const; // ▸ getting known
const HEAT_HOT = [255, 51, 85] as const; //  ▸ fingerprinted

/** Blend warm→hot by wear; `wear` 1.0 = at the monitored threshold. */
function heatColor(wear: number): string {
  const t = Math.max(0, Math.min(1, (wear - 0.34) / 1.4));
  const c = HEAT_WARM.map((w, i) => Math.round(w + (HEAT_HOT[i]! - w) * t));
  return `rgb(${c[0]} ${c[1]} ${c[2]})`;
}

function MapChip({
  x,
  y,
  label,
  color,
  title,
}: {
  x: number;
  y: number;
  label: string;
  color: string;
  title?: string;
}) {
  const w = chipWidth(label);
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={11}
        fill="#080b11"
        stroke={color}
        strokeWidth={0.8}
        opacity={0.95}
      />
      <text
        x={x + w / 2}
        y={y + 8}
        fontSize={7}
        fill={color}
        textAnchor="middle"
        style={{ fontFamily: MONO, letterSpacing: 0.6 }}
      >
        {label}
        {title && <title>{title}</title>}
      </text>
    </g>
  );
}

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
  // A shell egg pointed at something. Drawn here rather than by the egg's own
  // cue because the cue is over long before the player can look — see
  // `networkStore.mapMark`.
  const mapMark = useNetworkStore((s) => s.mapMark);
  const blackouts = useNetworkStore((s) => s.blackouts);
  const credentials = usePlayerStore((s) => s.credentials);
  const rivalEtaFor = useNetworkStore((s) => s.rivalEtaFor);
  const sensorLevel = usePlayerStore((s) => s.hardware.sensor);
  const activeMission = useGameStore((s) => s.activeMission);
  const openOrFocusApp = useGameStore((s) => s.openOrFocusApp);
  const openPhishing = useUIStore((s) => s.openPhishing);
  const openCold = useUIStore((s) => s.openCold);
  const discovered = useNetworkStore((s) => s.discoveredServerIds);
  const probe = useNetworkStore((s) => s.probe);
  // Read the live clock tick directly from gameStore — it's the source of
  // truth. networkStore.currentTick is a mirror that updates one set() later
  // and made the probe ring look frozen at 0%.
  const currentTick = useGameStore((s) => s.clock.tick);
  const isPaused = useGameStore((s) => s.clock.paused);
  // Server ids currently inside an ICS blackout window — drawn as an amber
  // ⚡ BLACKOUT chip so the player can plan a cooler route while the lights are out.
  const darkened = useMemo(() => {
    const out = new Set<string>();
    for (const id in blackouts) {
      if (currentTick < (blackouts[id] ?? 0)) out.add(id);
    }
    return out;
  }, [blackouts, currentTick]);
  // Tenants a live federation token is pre-solving (serverId → clear-tick), so
  // the map can badge the supply-chain soft window while it holds.
  const federated = useMemo(() => {
    const out = new Map<string, number>();
    for (const c of credentials) {
      if (c.federationSourceId && PhishingEngine.credentialFresh(c, currentTick)) {
        out.set(c.serverId, c.rotatesAtTick ?? currentTick);
      }
    }
    return out;
  }, [credentials, currentTick]);
  const startProbe = useNetworkStore((s) => s.startProbe);
  const cancelProbe = useNetworkStore((s) => s.cancelProbe);
  const scannerLevel = usePlayerStore((s) => s.hardware.scanner);
  const hostility = useNemesisStore((s) => s.hostility);
  const nemesisContacted = useNemesisStore((s) => s.contacted);
  const hopHistogram = useNemesisStore((s) => s.hopHistogram);
  const linkHistogram = useNemesisStore((s) => s.linkHistogram);

  const discoveredSet = useMemo(() => new Set(discovered), [discovered]);
  // A satellite UPLINK PIGGYBACK widens the reach map-wide while its window holds.
  const scannerBoost = useNetworkStore((s) => s.scannerBoost);
  const scannerRange = useMemo(() => {
    const bonus =
      scannerBoost && currentTick < scannerBoost.untilTick ? scannerBoost.bonus : 0;
    return DiscoveryEngine.boostedRange(scannerLevel, bonus);
  }, [scannerLevel, scannerBoost, currentTick]);
  const ghosts = useMemo(
    () => DiscoveryEngine.computeGhosts(servers, discoveredSet, scannerRange),
    [servers, discoveredSet, scannerRange],
  );

  // ── Hand-arranged layout ────────────────────────────────────────────────
  // Nodes are draggable; the override lives in the store (and the save), never
  // in the world data — no engine reads coordinates, so this stays cosmetic.
  const layout = useNetworkStore((s) => s.layout);
  const setServerPosition = useNetworkStore((s) => s.setServerPosition);
  const resetLayout = useNetworkStore((s) => s.resetLayout);
  const hasLayout = Object.keys(layout).length > 0;
  // The in-flight drag is local state so a drag doesn't write to the store —
  // and therefore the autosave — on every pointer move. Committed on release.
  // Carries the drag origin too, so the anchor frame renders from state rather
  // than from `nodeDragRef` (a ref read during render).
  const [dragPos, setDragPos] = useState<{
    id: string;
    x: number;
    y: number;
    origX: number;
    origY: number;
  } | null>(null);

  const placedServers = useMemo(() => {
    if (!dragPos && !hasLayout) return servers;
    return servers.map((s) => {
      const at = dragPos?.id === s.id ? dragPos : layout[s.id];
      return at ? { ...s, x: at.x, y: at.y } : s;
    });
  }, [servers, layout, dragPos, hasLayout]);

  // ── What the traffic monitor picks up ───────────────────────────────────
  // Contacts are gated by the gateway's sensor module: range in hops from your
  // own box, and how much of each contact resolves. The cover/tip-off EFFECT
  // is unconditional (see AgentEngine) — only the readout is bought.
  const gatewayDistances = useMemo(
    () => SensorEngine.hopDistances(servers, 'gateway'),
    [servers],
  );
  const sensorContacts = useMemo(
    () => SensorEngine.contacts(npcs, gatewayDistances, sensorLevel),
    [npcs, gatewayDistances, sensorLevel],
  );
  const readsStance = SensorEngine.readsStance(sensorLevel);
  /** Agents the player can actually identify as neutral/rival, for the chips. */
  const knownAgents = useMemo(
    () => (readsStance ? sensorContacts.map((c) => c.npc) : []),
    [readsStance, sensorContacts],
  );

  const liveRoute = session?.connected ? session.bounceRoute : route;
  const hoveredServer = useMemo(
    () => servers.find((s) => s.id === hovered),
    [hovered, servers],
  );
  const target = liveRoute[liveRoute.length - 1];
  const targetServer = useMemo(
    () => servers.find((s) => s.id === target),
    [target, servers],
  );

  // Everything that DRAWS reads the placed positions; the discovery/ghost math
  // keeps reading raw `servers` so a drag can never touch gameplay.
  const serverById = useMemo(() => {
    const m = new Map<string, WorldServer>();
    placedServers.forEach((s) => m.set(s.id, s));
    return m;
  }, [placedServers]);

  const edges = useMemo(() => {
    const pairs = new Set<string>();
    const list: Array<{ a: WorldServer; b: WorldServer; key: string }> = [];
    placedServers.forEach((a) => {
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
  }, [placedServers, serverById]);

  // Keys of every leg that IS a real graph edge — lets the route renderer tell
  // an adjacent hop (drawn by the topology loop) from one that bounces via
  // other nodes (drawn separately, or it would show no line at all).
  const edgeKeySet = useMemo(
    () => new Set(edges.map((e) => e.key)),
    [edges],
  );

  const routeEdges = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < liveRoute.length - 1; i++) {
      const a = liveRoute[i]!;
      const b = liveRoute[i + 1]!;
      set.add([a, b].sort().join('|'));
    }
    return set;
  }, [liveRoute]);

  // Paint order: plain nodes first, then the mission target, route hops, and
  // the hovered card last — a highlighted card is never half-covered by a
  // neighbour it happens to sit next to.
  const visibleServers = useMemo(() => {
    const rank = (s: WorldServer) =>
      s.id === dragPos?.id
        ? 4
        : s.id === hovered
          ? 3
          : liveRoute.includes(s.id)
            ? 2
            : s.id === activeMissionTarget
              ? 1
              : 0;
    return placedServers
      .filter((s) => discoveredSet.has(s.id) || ghosts.has(s.id))
      .sort((a, b) => rank(a) - rank(b));
  }, [
    placedServers,
    discoveredSet,
    ghosts,
    hovered,
    liveRoute,
    activeMissionTarget,
    dragPos,
  ]);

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
  //
  // The delta is scaled by the live game speed on each tick. `advanceProbe`
  // measures against `durationTicks * 500`, which is the wall-clock budget at
  // 1× — at 2× / 4× the tick-based completer (`tickProbe`) yanks the probe off
  // in half / a quarter of that time, so without the multiplier the visual
  // ring never got past 50% / 25% of its arc. Reading speed via getState()
  // inside the interval is intentional: an in-flight speed change picks up on
  // the next 120ms beat rather than tearing the effect down and restarting it.
  const advanceProbe = useNetworkStore((s) => s.advanceProbe);
  useEffect(() => {
    if (!probe || isPaused) return;
    let last = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const speed = useGameStore.getState().clock.speed;
      advanceProbe((now - last) * speed);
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
  // Mirrors `dragRef` for the cursor: the ref drives the pan maths, the state
  // drives the render (a ref read during render would not re-render on its own).
  const [panning, setPanning] = useState(false);

  // Re-fit the camera around the bounds of what the player can actually SEE.
  // Fitting to `placedServers` framed undiscovered hosts too, so on a fresh
  // save the four known nodes were shoved into the bottom-left corner of a
  // mostly empty canvas — the camera was dutifully framing invisible things.
  // Keyed on the id set (not the array) so hover-reordering doesn't rebuild it.
  const visibleIdKey = visibleServers.map((s) => s.id).join(',');
  const worldBounds = useMemo(() => {
    const subject = visibleServers.length > 0 ? visibleServers : placedServers;
    if (subject.length === 0) return CORE_BOX;
    // Half a card plus a comfortable gutter, so no node is ever flush against
    // the frame after a fit.
    const margin = CARD_W / 2 + 70;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    subject.forEach((s) => {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleIdKey, placedServers]);

  /**
   * Expand a world box to the viewport's aspect ratio so a fit never
   * letterboxes. Without this, `FIT` on a wide window left the graph squeezed
   * into a column with dead grid either side — which is exactly how the map
   * looked on first boot: every node crammed into the lower third of a mostly
   * empty canvas.
   */
  const fitBox = (b: { x: number; y: number; w: number; h: number }) => {
    // LAYOUT size, never getBoundingClientRect: the rect is post-transform, and
    // the window's `window-open` unfold starts at scaleY(0.4). The first-paint
    // fit runs inside that 130ms, read an aspect 2.5× too wide, slammed into
    // MAX_W and left the map opened at a zoom where no card was legible. The
    // parent's client box ignores transforms (and unlike an <svg>'s own
    // clientWidth it is reliable in every engine).
    const box = svgRef.current?.parentElement;
    const aspect =
      box && box.clientHeight > 0 ? box.clientWidth / box.clientHeight : 16 / 10;
    let w = b.w;
    let h = b.h;
    if (w / h < aspect) w = h * aspect;
    else h = w / aspect;
    // Respect the zoom clamps so a tiny early-game world doesn't slam the
    // camera past MIN_W and render four nodes at billboard size.
    const clampedW = Math.max(MIN_W, Math.min(MAX_W, w));
    const clampedH = clampedW / aspect;
    return {
      x: b.x + b.w / 2 - clampedW / 2,
      y: b.y + b.h / 2 - clampedH / 2,
      w: clampedW,
      h: clampedH,
    };
  };

  // Frame the world once, on first paint. The camera used to open on a fixed
  // CORE_BOX that no longer matched where procgen actually placed things.
  const didAutoFit = useRef(false);
  useEffect(() => {
    if (didAutoFit.current || placedServers.length === 0) return;
    // A frame's delay so the <svg> has been measured and the aspect is real.
    //
    // The flag is raised when the fit LANDS, not when it is scheduled. Raising
    // it here left the map permanently unfitted: the cleanup cancels the frame
    // whenever this effect re-runs first — which StrictMode's remount does on
    // every mount in dev — and the re-run then saw the flag and bailed, so the
    // camera sat on the stock CORE_BOX forever. That box has a different aspect
    // from the window, so `meet` letterboxed the map and the nodes were shoved
    // into a corner until the player pressed [FIT].
    const id = window.requestAnimationFrame(() => {
      didAutoFit.current = true;
      setCam(fitBox(worldBounds));
    });
    return () => window.cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placedServers.length, worldBounds]);

  /**
   * A shell egg flagged a node — go and look at it.
   *
   * Without this the mark was technically correct and practically useless: the
   * rain surfaces a host anywhere on the wire, the toast says it is flagged on
   * your map, and then the camera is still framing wherever it was, which on a
   * fresh run is usually nowhere near the new node. Being told to look at
   * something you cannot see is worse than not being told.
   *
   * Only pans on a *new* mark, so it cannot fight the player for the camera
   * while they are reading, and only when the marked node is genuinely
   * off-screen — a mark already in view needs no help and moving the map under
   * someone who is looking at the right thing is its own small insult.
   */
  const lastMarkRef = useRef<string | null>(null);
  useEffect(() => {
    if (!mapMark) {
      lastMarkRef.current = null;
      return;
    }
    // A stable key per mark instance — the rabbit is identified by its host,
    // the echo (which has no host) by its own address, so a fresh echo always
    // re-pans even though every echo has serverId === null.
    const key = mapMark.serverId ?? `echo:${mapMark.ip}`;
    if (key === lastMarkRef.current) return;
    lastMarkRef.current = key;
    // Where to look: the rabbit's now-visible host node, or the echo's own
    // free-floating position.
    const target =
      mapMark.kind === 'rabbit' && mapMark.serverId
        ? placedServers.find((s) => s.id === mapMark.serverId) ?? null
        : mapMark.pos ?? null;
    if (!target) return;
    const onScreen =
      target.x > cam.x + CARD_W && target.x < cam.x + cam.w - CARD_W &&
      target.y > cam.y + CARD_H && target.y < cam.y + cam.h - CARD_H;
    if (onScreen) return;
    // Reacting to an external store event (a fresh mark), not deriving state.
    // oxlint-disable-next-line react/set-state-in-effect
    setCam((c) => ({ ...c, x: target.x - c.w / 2, y: target.y - c.h / 2 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapMark?.serverId, mapMark?.ip, placedServers]);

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
        // Anchor zoom under the cursor so the point under it stays put — both
        // before and after, through the letterbox-aware mapping.
        const before = screenToWorld(prev, rect, cx, cy);
        const next = { x: prev.x, y: prev.y, w: newW, h: newH };
        const after = screenToWorld(next, rect, cx, cy);
        return {
          x: prev.x + (before.x - after.x),
          y: prev.y + (before.y - after.y),
          w: newW,
          h: newH,
        };
      });
      return;
    }

    // Two-finger scroll → pan in both axes. Map delta pixels to world units.
    setCam((prev) => {
      const perPx = worldUnitsPerPx(prev, rect);
      return {
        ...prev,
        x: prev.x + e.deltaX * perPx,
        y: prev.y + e.deltaY * perPx,
      };
    });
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
    setPanning(true);
  };
  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const perPx = worldUnitsPerPx(cam, rect);
    const dx = (e.clientX - drag.startX) * perPx;
    const dy = (e.clientY - drag.startY) * perPx;
    setCam((prev) => ({ ...prev, x: drag.camX - dx, y: drag.camY - dy }));
  };
  const handleMouseUp = () => {
    dragRef.current = null;
    setPanning(false);
  };

  // ── Node dragging ──────────────────────────────────────────────────────
  // Pointer capture on the node group so the drag survives the cursor leaving
  // the card. A press that never travels past the threshold stays a click, so
  // select-to-route is untouched.
  const nodeDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    curX: number;
    curY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const handleNodePointerDown = (
    e: React.PointerEvent<SVGGElement>,
    s: WorldServer,
  ) => {
    // Shift+drag stays a canvas pan, middle/right stay untouched.
    if (e.button !== 0 || e.shiftKey) return;
    // Clear the guard here, not in the click handler: a drag doesn't reliably
    // emit a trailing click, so a click-cleared flag could stay armed and eat
    // the NEXT genuine selection.
    suppressClickRef.current = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    nodeDragRef.current = {
      id: s.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: s.x,
      origY: s.y,
      curX: s.x,
      curY: s.y,
      moved: false,
    };
  };

  const handleNodePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    const d = nodeDragRef.current;
    const svg = svgRef.current;
    if (!d || !svg) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < NODE_DRAG_THRESHOLD_PX) return;
    d.moved = true;
    const rect = svg.getBoundingClientRect();
    // One uniform factor for both axes — the viewBox is fitted with `meet`, so
    // a per-axis factor makes the card lag the pointer on the letterboxed axis.
    const perPx = worldUnitsPerPx(cam, rect);
    d.curX = d.origX + dx * perPx;
    d.curY = d.origY + dy * perPx;
    setDragPos({ id: d.id, x: d.curX, y: d.curY, origX: d.origX, origY: d.origY });
  };

  const handleNodePointerUp = (e: React.PointerEvent<SVGGElement>) => {
    const d = nodeDragRef.current;
    nodeDragRef.current = null;
    if (!d) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (d.moved) {
      setServerPosition(d.id, d.curX, d.curY);
      SoundEngine.uiClick();
      // The click that follows this pointerup would otherwise select the node.
      suppressClickRef.current = true;
    }
    setDragPos(null);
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
    setCam(fitBox(worldBounds));
  };

  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <AppHeader
        title="NetMap"
        meta={
          <>
            <span className="text-text">{discovered.length}</span> known ·{' '}
            <span className="text-text">{ghosts.size}</span> ghost{ghosts.size === 1 ? '' : 's'} ·{' '}
            <span className="text-text">{Math.max(0, route.length - 1)}</span> hop{route.length - 1 === 1 ? '' : 's'} in route
          </>
        }
      >
        <HeaderPill tone="accent" title="Scanner reach — upgrade in the Darknet Market">
          SCAN L{scannerLevel} · {scannerRange}-HOP
        </HeaderPill>
          <button
            type="button"
            onClick={() => handleZoomButton(1 / 1.25)}
            className="w-6 h-[20px] flex items-center justify-center type-micro text-muted hover:text-primary hover:border-primary border border-border transition-colors"
            title="zoom in"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => handleZoomButton(1.25)}
            className="w-6 h-[20px] flex items-center justify-center type-micro text-muted hover:text-primary hover:border-primary border border-border transition-colors"
            title="zoom out"
          >
            −
          </button>
          <button
            type="button"
            onClick={handleResetCamera}
            className="h-[20px] px-2 type-micro tracking-widest text-primary-dim hover:text-background hover:bg-primary border border-primary-dim transition-colors"
            title="fit world"
          >
            FIT
          </button>
          <button
            type="button"
            onClick={() => {
              SoundEngine.uiClick();
              resetLayout();
            }}
            disabled={!hasLayout}
            title="Put every node back where the world put it"
            className="text-[10px] text-muted hover:text-accent disabled:opacity-30 tracking-widest"
          >
            [RESET LAYOUT]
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
      </AppHeader>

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
            cursor: panning ? 'grabbing' : 'grab',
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
                stroke="#0f151f"
                strokeWidth="1"
              />
            </pattern>
            {/* Coarser second grid — gives the canvas a sense of scale when
                zoomed out, where the 40-unit grid dissolves into noise. */}
            <pattern
              id="grid-major"
              width="200"
              height="200"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 200 0 L 0 0 0 200"
                fill="none"
                stroke="#16202e"
                strokeWidth="1"
              />
            </pattern>
            {/* Soft centre light so the map reads as lit space instead of a
                flat black sheet. */}
            <radialGradient id="map-depth" cx="50%" cy="46%" r="62%">
              <stop offset="0%" stopColor="#0f1826" />
              <stop offset="55%" stopColor="#0a0e15" />
              <stop offset="100%" stopColor="#06080b" />
            </radialGradient>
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
            fill="url(#map-depth)"
          />
          <rect
            className="netmap-bg"
            x={WORLD.x}
            y={WORLD.y}
            width={WORLD.w}
            height={WORLD.h}
            fill="url(#grid)"
          />
          <rect
            className="netmap-bg"
            x={WORLD.x}
            y={WORLD.y}
            width={WORLD.w}
            height={WORLD.h}
            fill="url(#grid-major)"
          />

          {edges.map(({ a, b, key }) => {
            const aVisible = discoveredSet.has(a.id) || ghosts.has(a.id);
            const bVisible = discoveredSet.has(b.id) || ghosts.has(b.id);
            // Skip edges between two hidden nodes (fog of war stays opaque).
            if (!aVisible && !bVisible) return null;
            // How often this exact leg has carried a bounce. Worn wire runs
            // warm so a re-tread is visible before you commit to it.
            const lw = linkWear(a.id, b.id, linkHistogram);
            const isRoute = routeEdges.has(key);
            if (isRoute) {
              const color = trace.active ? 'rgb(var(--color-danger))' : 'rgb(var(--color-primary))';
              return (
                <g key={key}>
                  {/* Wide translucent underlay = glow without a blur filter.
                      On a worn leg it burns warm instead of route-green, so
                      the dash still reads as "my route" but the wire is hot. */}
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={lw > 0 && !trace.active ? heatColor(lw) : color}
                    strokeWidth={lw > 0 && !trace.active ? 8 : 6}
                    opacity={
                      lw > 0 && !trace.active
                        ? Math.min(0.4, 0.12 + lw * 0.16)
                        : 0.1
                    }
                  >
                    {lw > 0 && !trace.active && (
                      <title>
                        WORN LEG — used {linkHistogram[key] ?? 0}× · the wire
                        you keep re-treading
                      </title>
                    )}
                  </line>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={color}
                    strokeWidth={1.8}
                    strokeDasharray="8 4"
                    style={{
                      animation: `dash-flow${trace.active ? '-reverse' : ''} 1s linear infinite`,
                    }}
                  />
                </g>
              );
            }
            // Edge touching a ghost = uncertain link — render dimmer + dashed.
            const aDisc = discoveredSet.has(a.id);
            const bDisc = discoveredSet.has(b.id);
            const bothDiscovered = aDisc && bDisc;
            // Links of the node under the cursor light up — makes "where can I
            // hop next" readable while building a route.
            const incident = !!hovered && (a.id === hovered || b.id === hovered);
            // The wire between two known hosts is the map's main structure — it
            // was rendering at #26344a/1px, which is sub-pixel grey on a
            // fitted camera and made the graph look like floating cards with
            // no network at all. Known↔known now reads clearly; unknown links
            // stay ghosted so discovery still means something.
            const stroke = incident
              ? 'rgb(var(--color-accent))'
              : lw > 0
                ? heatColor(lw)
                : bothDiscovered
                  ? '#3a5273'
                  : '#1d2836';
            return (
              <line
                key={key}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={stroke}
                strokeWidth={
                  incident ? 1.8 : lw > 0 ? 1.5 : bothDiscovered ? 1.25 : 0.9
                }
                opacity={
                  incident
                    ? 0.75
                    : lw > 0
                      ? Math.min(0.8, 0.35 + lw * 0.3)
                      : bothDiscovered
                        ? 0.9
                        : 0.45
                }
                strokeDasharray={bothDiscovered ? undefined : '3 5'}
              >
                {lw > 0 && (
                  <title>
                    WORN LEG — this stretch has carried{' '}
                    {linkHistogram[key] ?? 0} bounce
                    {(linkHistogram[key] ?? 0) === 1 ? '' : 's'}
                  </title>
                )}
              </line>
            );
          })}

          {/* Route legs whose two hops aren't directly wired — they bounce via
              other nodes (e.g. NexLink → [REDACTED] via the gateway). The
              topology-edge loop above only draws legs that exist in the graph,
              so these would show no line at all. Draw them here with the SAME
              green dash so the whole bounce route reads as one continuous path,
              adjacent or not. (Particle trails were removed — they drew a
              dotted line between every hop and sprawled across empty space.) */}
          {liveRoute.length > 1 &&
            liveRoute.slice(0, -1).map((id, i) => {
              const a = serverById.get(id);
              const b = serverById.get(liveRoute[i + 1]!);
              if (!a || !b) return null;
              const key = [a.id, b.id].sort().join('|');
              // Adjacent hop — already drawn as a green dash by the loop above.
              if (edgeKeySet.has(key)) return null;
              const lw = linkWear(a.id, b.id, linkHistogram);
              const warm = lw > 0 && !trace.active;
              const color = trace.active ? 'rgb(var(--color-danger))' : 'rgb(var(--color-primary))';
              return (
                <g key={`routeleg-${i}`}>
                  {/* Wide translucent underlay = glow without a blur filter,
                      matching the topology-adjacent route legs. */}
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={warm ? heatColor(lw) : color}
                    strokeWidth={warm ? 8 : 6}
                    opacity={warm ? Math.min(0.4, 0.12 + lw * 0.16) : 0.1}
                  >
                    {warm && (
                      <title>
                        WORN LEG — used {linkHistogram[key] ?? 0}× · the wire
                        you keep re-treading
                      </title>
                    )}
                  </line>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={color}
                    strokeWidth={1.8}
                    strokeDasharray="8 4"
                    style={{
                      animation: `dash-flow${trace.active ? '-reverse' : ''} 1s linear infinite`,
                    }}
                  />
                </g>
              );
            })}

          {/* Drag anchor — where the node sat before you picked it up. */}
          {dragPos && (
            <g pointerEvents="none" opacity={0.4}>
              <line
                x1={dragPos.origX}
                y1={dragPos.origY}
                x2={dragPos.x}
                y2={dragPos.y}
                stroke="rgb(var(--color-accent))"
                strokeWidth={0.9}
                strokeDasharray="3 4"
              />
              <rect
                x={dragPos.origX + CARD_X}
                y={dragPos.origY + CARD_Y}
                width={CARD_W}
                height={CARD_H}
                fill="none"
                stroke="rgb(var(--color-accent))"
                strokeWidth={0.9}
                strokeDasharray="4 3"
              />
            </g>
          )}

          {visibleServers.map((s) => {
            const style = TYPE_STYLE[s.type];
            const sectorMeta = SECTOR_META[s.sector];
            const isHovered = s.id === hovered;
            const routeIdx = liveRoute.indexOf(s.id);
            const isInRoute = routeIdx >= 0;
            const isTarget = s.id === activeMissionTarget;
            const hackedRing = s.hacked && !isInRoute;
            const isGhost = !discoveredSet.has(s.id);
            const isProbing = probe?.serverId === s.id;
            // Worn hop the FSB has fingerprinted — routing through it speeds
            // the trace (see routeFamiliarityMultiplier). Telegraph it so the
            // route stays a spatial decision, not a memorised path.
            const monitored = !isGhost && isHopMonitored(s.id, hopHistogram);
            // Wear builds visibly from the first reuse — the node runs warm
            // long before it flips to ◉ WATCHED and starts costing trace.
            const wear = isGhost ? 0 : hopWear(s.id, hopHistogram);
            // A live foothold from a prior breach — re-entry skips the
            // front-door bypass while it lasts. Telegraph it so the player
            // knows which boxes are still warm.
            const hasFoothold =
              !isGhost && BackdoorEngine.isLive(s.backdoor, currentTick);
            // Hardening telegraph — compare current proxies/pwStrength against
            // the baseline so the player sees which servers have got tougher.
            const baseline = WORLD_SERVERS.find((b) => b.id === s.id);
            const reinforced =
              !isGhost &&
              baseline &&
              (s.proxies > baseline.proxies ||
                s.passwordStrength > baseline.passwordStrength ||
                s.securityLevel > baseline.securityLevel);
            // Sector accent overrides the type stroke when the sector has
            // its own colour identity (everything except 'core').
            const baseStroke =
              s.sector === 'core' ? style.stroke : sectorMeta.accent;
            const stroke = isInRoute ? 'rgb(var(--color-primary))' : baseStroke;
            const strokeWidth = isInRoute ? 1.8 : isHovered ? 1.6 : 1;
            // Only what matters right now carries a full-strength border; the
            // rest of the map sits back a step so hierarchy is readable.
            const borderOpacity =
              isInRoute || isTarget || isHovered ? 1 : 0.68;
            const filter =
              isInRoute || isTarget ? 'url(#node-glow)' : undefined;
            const name = isGhost ? '???' : clipName(s.name);

            // Status chips ride in a packed, centred row under the card
            // instead of the old glyphs floating at fixed ±32 offsets, which
            // drifted over whatever node happened to sit next door.
            const chips: { label: string; color: string; title: string }[] = [];
            // Live, perishable: who is standing on this node right now. Cover
            // is the reason to route THROUGH a node this tick; a rival is the
            // reason not to.
            if (!isGhost) {
              const here = AgentEngine.agentsAt(knownAgents, s.id);
              const rival = here.find(
                (n) => AgentEngine.stanceOf(n) === 'racing',
              );
              const neutral = here.find(
                (n) => AgentEngine.stanceOf(n) === 'drifting',
              );
              if (rival) {
                chips.push({
                  label: `⚠ ${rival.handle}`,
                  color: 'rgb(var(--color-warn))',
                  title: `${rival.handle} is racing you to a contract. Bounce through here and they make you — the trace runs ${Math.round(AgentEngine.TIPOFF_PER_HOP * 100)}% hotter.`,
                });
              } else if (neutral) {
                chips.push({
                  label: `◈ COVER · ${neutral.handle}`,
                  color: '#7ec8ff',
                  title: `${neutral.handle} is working this node. Route through it and you ride their noise: −${Math.round(AgentEngine.COVER_PER_HOP * 100)}% trace and this hop takes NO fingerprint wear. They'll move on in a few ticks.`,
                });
              }
            }
            // Goes on FIRST so it reads before the wear/foothold chips — the
            // player just asked a question and this is the answer to it. Only
            // `rabbit` attaches to a node; `echo` is a free-floating anomaly
            // drawn separately (it has no serverId).
            if (mapMark && mapMark.kind === 'rabbit' && mapMark.serverId === s.id) {
              chips.push({
                label: '◈ WHITE RABBIT',
                color: 'rgb(var(--color-primary))',
                title: `The rain surfaced this host. It was in the fog until you typed the word — it is yours now, the flag is just so you can find it.`,
              });
            }
            if (monitored) {
              chips.push({
                label: `◉ WATCHED +${Math.round(hopTracePenalty(s.id, hopHistogram) * 100)}%`,
                color: '#ff3355',
                title: `MONITORED HOP · used ${hopHistogram[s.id]} times · routing through here speeds the trace by that much. Vary your route and it cools off.`,
              });
            }
            if (hasFoothold) {
              chips.push({
                label: '⌂ FOOTHOLD',
                color: 'rgb(var(--color-primary))',
                title: `FOOTHOLD ACTIVE · you're still inside · re-entry skips the proxy + password bypass for ${BackdoorEngine.remainingTicks(s.backdoor, currentTick)}t. Scrub your logs here to keep it — a noticed footprint closes it.`,
              });
            }
            if (reinforced && baseline) {
              chips.push({
                label: '✚ HARDENED',
                color: 'rgb(var(--color-warn))',
                title: `REINFORCED · proxies ${baseline.proxies}→${s.proxies} · password ${baseline.passwordStrength}→${s.passwordStrength} · sec ${baseline.securityLevel}→${s.securityLevel}`,
              });
            }
            if (darkened.has(s.id)) {
              const left = Math.max(0, (blackouts[s.id] ?? 0) - currentTick);
              chips.push({
                label: `⚡ BLACKOUT · ${left}t`,
                color: '#ff9a3c',
                title: `GRID BLACKOUT · the lights are out here for ${left}t · routing a hack through or against this node runs the trace cooler while it lasts.`,
              });
            }
            if (federated.has(s.id)) {
              const left = Math.max(0, (federated.get(s.id) ?? 0) - currentTick);
              chips.push({
                label: `⧉ FEDERATED · ${left}t`,
                color: '#8f9bff',
                title: `FEDERATION TOKEN · an IdP you breached trusts this host · its auth phase is pre-solved for ${left}t. Hit it before the token rotates.`,
              });
            }
            const chipsWidth = chips.reduce(
              (w, c) => w + chipWidth(c.label) + 3,
              -3,
            );
            let chipX = -chipsWidth / 2;

            const isDragging = dragPos?.id === s.id;

            const handleClick = () => {
              // A press that turned into a drag must not also select the node.
              // (Re-armed on the next pointerdown, not here.)
              if (suppressClickRef.current) return;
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
                transform={`translate(${s.x} ${s.y})`}
                style={{
                  cursor: isDragging ? 'grabbing' : 'pointer',
                  opacity: isGhost ? 0.62 : 1,
                }}
                onMouseEnter={() => hoverServer(s.id)}
                onMouseLeave={() => hoverServer(null)}
                onPointerDown={(e) => handleNodePointerDown(e, s)}
                onPointerMove={handleNodePointerMove}
                onPointerUp={handleNodePointerUp}
                onPointerCancel={handleNodePointerUp}
                onClick={handleClick}
              >
                {/* A shell egg pointed here. Two expanding rings so the node
                    catches the eye from across the map — the chip says WHAT,
                    but the player has to find the card before they can read
                    it, and by the time this draws the cue that created it is
                    long gone. */}
                {mapMark && mapMark.kind === 'rabbit' && mapMark.serverId === s.id && (
                  <g pointerEvents="none">
                    {[0, 1].map((i) => (
                      <rect
                        key={i}
                        x={CARD_X - 6}
                        y={CARD_Y - 6}
                        width={CARD_W + 12}
                        height={CARD_H + 12}
                        fill="none"
                        stroke="rgb(var(--color-primary))"
                        strokeWidth={1.2}
                      >
                        <animate
                          attributeName="opacity"
                          values="0.9;0"
                          dur="2.2s"
                          begin={`${i * 1.1}s`}
                          repeatCount="indefinite"
                        />
                        <animate
                          attributeName="x"
                          values={`${CARD_X - 6};${CARD_X - 26}`}
                          dur="2.2s"
                          begin={`${i * 1.1}s`}
                          repeatCount="indefinite"
                        />
                        <animate
                          attributeName="y"
                          values={`${CARD_Y - 6};${CARD_Y - 26}`}
                          dur="2.2s"
                          begin={`${i * 1.1}s`}
                          repeatCount="indefinite"
                        />
                        <animate
                          attributeName="width"
                          values={`${CARD_W + 12};${CARD_W + 52}`}
                          dur="2.2s"
                          begin={`${i * 1.1}s`}
                          repeatCount="indefinite"
                        />
                        <animate
                          attributeName="height"
                          values={`${CARD_H + 12};${CARD_H + 52}`}
                          dur="2.2s"
                          begin={`${i * 1.1}s`}
                          repeatCount="indefinite"
                        />
                      </rect>
                    ))}
                  </g>
                )}

                {/* Wear heat — offset frames that warm up with reuse and go
                    red + pulsing once the hop is fingerprinted. */}
                {wear > 0 && (
                  <g pointerEvents="none">
                    <rect
                      x={CARD_X - 2.5}
                      y={CARD_Y - 2.5}
                      width={CARD_W + 5}
                      height={CARD_H + 5}
                      fill="none"
                      stroke={heatColor(wear)}
                      strokeWidth={1}
                      opacity={Math.min(0.8, 0.22 + wear * 0.35)}
                    />
                    {wear >= 1 && (
                      <rect
                        x={CARD_X - 7}
                        y={CARD_Y - 7}
                        width={CARD_W + 14}
                        height={CARD_H + 14}
                        fill="none"
                        stroke={heatColor(wear)}
                        strokeWidth={0.9}
                        opacity={0.5}
                      >
                        <animate
                          attributeName="opacity"
                          values="0.55;0.1;0.55"
                          dur="1.9s"
                          repeatCount="indefinite"
                        />
                      </rect>
                    )}
                  </g>
                )}

                {/* Hover halo — a thin offset frame, no blur, no shadow. */}
                {isHovered && (
                  <rect
                    x={CARD_X - 4}
                    y={CARD_Y - 4}
                    width={CARD_W + 8}
                    height={CARD_H + 8}
                    fill="none"
                    stroke="rgb(var(--color-accent))"
                    strokeWidth={0.9}
                    opacity={0.45}
                  />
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
                  const r = 58;
                  const c = 2 * Math.PI * r;
                  return (
                    <g>
                      <circle
                        cx={0}
                        cy={0}
                        r={r}
                        fill="none"
                        stroke="rgb(var(--color-accent))"
                        strokeWidth={1.6}
                        strokeDasharray={`${c * frac} ${c - c * frac}`}
                        transform="rotate(-90)"
                        opacity={0.9}
                      />
                      <text
                        x={0}
                        y={CARD_Y + CARD_H + 12}
                        fontSize="8"
                        fill={isPaused ? 'rgb(var(--color-warn))' : 'rgb(var(--color-accent))'}
                        textAnchor="middle"
                        style={{ fontFamily: MONO, letterSpacing: 2 }}
                      >
                        {isPaused
                          ? `PROBE PAUSED ${Math.round(frac * 100)}%`
                          : `PROBING ${Math.round(frac * 100)}%`}
                      </text>
                    </g>
                  );
                })()}

                {/* ── Card body ─────────────────────────────────────────── */}
                <rect
                  x={CARD_X}
                  y={CARD_Y}
                  width={CARD_W}
                  height={CARD_H}
                  fill="#080b11"
                />
                {/* Icon column + title strip sit a shade lighter — the card
                    reads as a mini window: icon rail, title, body. */}
                <rect
                  x={CARD_X}
                  y={CARD_Y}
                  width={ICON_COL}
                  height={CARD_H}
                  fill={style.fill}
                  opacity={0.9}
                />
                <rect
                  x={CARD_X + ICON_COL}
                  y={CARD_Y}
                  width={CARD_W - ICON_COL}
                  height={CARD_H / 2}
                  fill={style.fill}
                  opacity={0.55}
                />
                {isInRoute && (
                  <rect
                    x={CARD_X}
                    y={CARD_Y}
                    width={CARD_W}
                    height={CARD_H}
                    fill="rgb(var(--color-primary))"
                    opacity={0.05}
                  />
                )}
                {/* Left accent edge — carries the sector colour even when the
                    border is dimmed back. */}
                <rect
                  x={CARD_X}
                  y={CARD_Y}
                  width={2.5}
                  height={CARD_H}
                  fill={baseStroke}
                  opacity={isGhost ? 0.35 : 0.85}
                />
                <line
                  x1={CARD_X + ICON_COL}
                  y1={DIVIDER_Y}
                  x2={CARD_X + CARD_W}
                  y2={DIVIDER_Y}
                  stroke={stroke}
                  strokeWidth={0.8}
                  opacity={0.28}
                />
                <line
                  x1={CARD_X + ICON_COL}
                  y1={CARD_Y}
                  x2={CARD_X + ICON_COL}
                  y2={CARD_Y + CARD_H}
                  stroke={stroke}
                  strokeWidth={0.8}
                  opacity={0.28}
                />

                {/* Sigil rail — now INSIDE the card, so the mark stops
                    colliding with the link lines running behind the node. */}
                {isGhost ? (
                  <g opacity={0.7}>
                    <rect
                      x={SIGIL_X + 3}
                      y={-10}
                      width={SIGIL_BOX - 6}
                      height={20}
                      fill="none"
                      stroke={baseStroke}
                      strokeWidth={0.9}
                      strokeDasharray="3 2"
                    />
                    <text
                      x={SIGIL_X + SIGIL_BOX / 2}
                      y={3.5}
                      fontSize="11"
                      fill={baseStroke}
                      textAnchor="middle"
                      style={{ fontFamily: MONO, fontWeight: 700 }}
                    >
                      ?
                    </text>
                  </g>
                ) : (
                  <svg
                    x={SIGIL_X}
                    y={-SIGIL_BOX / 2}
                    width={SIGIL_BOX}
                    height={SIGIL_BOX}
                    viewBox="0 0 48 48"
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

                <text
                  x={TEXT_X}
                  y={-6.5}
                  fontSize={NAME_SIZE}
                  fill={stroke}
                  textAnchor="start"
                  style={{ fontFamily: MONO, fontWeight: 600 }}
                >
                  {name}
                  {!isGhost && <title>{s.name}</title>}
                </text>
                <text
                  x={TEXT_X}
                  y={9}
                  fontSize="7"
                  fill={isGhost ? '#4a5568' : '#6c7d94'}
                  textAnchor="start"
                  style={{ fontFamily: MONO, letterSpacing: 0.4 }}
                >
                  {isGhost ? '?.?.?.?' : s.ip}
                </text>

                {/* Security as a full-width segmented bar along the card's
                    bottom — legible at map scale, unlike the old 4×2px pips. */}
                {Array.from({ length: 5 }).map((_, i) => {
                  const track = CARD_X + CARD_W - PAD - TEXT_X;
                  const gap = 2.4;
                  const seg = (track - gap * 4) / 5;
                  return (
                    <rect
                      key={i}
                      x={TEXT_X + i * (seg + gap)}
                      y={13.4}
                      width={seg}
                      height={2.8}
                      fill={i < s.securityLevel ? stroke : '#1b2331'}
                      opacity={i < s.securityLevel ? (isGhost ? 0.5 : 0.9) : 1}
                    />
                  );
                })}

                {/* Owned access persists visually — a small filled tick. */}
                {hackedRing && (
                  <circle cx={CARD_X + CARD_W - 7} cy={-10} r={2.6} fill="rgb(var(--color-primary))" opacity={0.9}>
                    <title>BREACHED — you have owned this box</title>
                  </circle>
                )}

                {/* Border last so it stays crisp over the fills. */}
                <rect
                  x={CARD_X}
                  y={CARD_Y}
                  width={CARD_W}
                  height={CARD_H}
                  fill="none"
                  stroke={stroke}
                  strokeDasharray={isGhost ? '4 3' : undefined}
                  strokeWidth={strokeWidth}
                  opacity={borderOpacity}
                  filter={filter}
                />

                {/* ── Chips above: hop order + mission target ───────────── */}
                {isInRoute && (
                  <MapChip
                    x={CARD_X}
                    y={CARD_Y - 14}
                    label={routeIdx === 0 ? 'GW' : `${routeIdx}`}
                    color="rgb(var(--color-primary))"
                    title={
                      routeIdx === 0
                        ? 'YOUR GATEWAY — route origin'
                        : `BOUNCE HOP ${routeIdx} of ${liveRoute.length - 1}`
                    }
                  />
                )}
                {isTarget && (
                  <MapChip
                    x={-chipWidth('TARGET') / 2}
                    y={CARD_Y - 14}
                    label="TARGET"
                    color="#ff3355"
                    title="Contract target"
                  />
                )}

                {/* ── Chips below: world state ─────────────────────────── */}
                {chips.map((c) => {
                  const x = chipX;
                  chipX += chipWidth(c.label) + 3;
                  return (
                    <MapChip
                      key={c.label}
                      x={x}
                      y={CARD_Y + CARD_H + 3}
                      label={c.label}
                      color={c.color}
                      title={c.title}
                    />
                  );
                })}
              </g>
            );
          })}

          {/* The `ping` echo — a free-floating anomaly, not a server. It draws
              in the same mini-window grammar as every host (icon rail · name ·
              IP · bottom line) so it belongs to the map instead of sitting on
              top of it as a stray mark — but the red palette, the dashed border
              (the map's language for 'not a solid node'), the crosshair sigil
              and a dead `ttl=0` where a host wears its security bar all say the
              whole point out loud: nothing is behind this address. */}
          {mapMark && mapMark.kind === 'echo' && mapMark.pos && (
            <g transform={`translate(${mapMark.pos.x}, ${mapMark.pos.y})`} pointerEvents="none">
              {/* Sonar rings — a ping, expanding out. Kept from the original
                  mark, but now framing the card rather than a bare crosshair. */}
              {[0, 1, 2].map((i) => (
                <rect
                  key={i}
                  x={CARD_X - 6}
                  y={CARD_Y - 6}
                  width={CARD_W + 12}
                  height={CARD_H + 12}
                  fill="none"
                  stroke="rgb(var(--color-danger))"
                  strokeWidth={1}
                >
                  <animate attributeName="x" values={`${CARD_X - 6};${CARD_X - 30}`} dur="2.4s" begin={`${i * 0.8}s`} repeatCount="indefinite" />
                  <animate attributeName="y" values={`${CARD_Y - 6};${CARD_Y - 30}`} dur="2.4s" begin={`${i * 0.8}s`} repeatCount="indefinite" />
                  <animate attributeName="width" values={`${CARD_W + 12};${CARD_W + 60}`} dur="2.4s" begin={`${i * 0.8}s`} repeatCount="indefinite" />
                  <animate attributeName="height" values={`${CARD_H + 12};${CARD_H + 60}`} dur="2.4s" begin={`${i * 0.8}s`} repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.65;0" dur="2.4s" begin={`${i * 0.8}s`} repeatCount="indefinite" />
                </rect>
              ))}

              {/* Card body — same shape/fills as a host card, red-tinted. */}
              <rect x={CARD_X} y={CARD_Y} width={CARD_W} height={CARD_H} fill="#0b0d12" />
              <rect x={CARD_X} y={CARD_Y} width={ICON_COL} height={CARD_H} fill="rgb(var(--color-danger))" opacity={0.14} />
              <rect x={CARD_X + ICON_COL} y={CARD_Y} width={CARD_W - ICON_COL} height={CARD_H / 2} fill="rgb(var(--color-danger))" opacity={0.08} />
              <rect x={CARD_X} y={CARD_Y} width={2.5} height={CARD_H} fill="rgb(var(--color-danger))" opacity={0.85} />
              <line x1={CARD_X + ICON_COL} y1={DIVIDER_Y} x2={CARD_X + CARD_W} y2={DIVIDER_Y} stroke="rgb(var(--color-danger))" strokeWidth={0.8} opacity={0.28} />
              <line x1={CARD_X + ICON_COL} y1={CARD_Y} x2={CARD_X + ICON_COL} y2={CARD_Y + CARD_H} stroke="rgb(var(--color-danger))" strokeWidth={0.8} opacity={0.28} />

              {/* Crosshair as the sigil — the old mark, now living in the icon
                  rail where every other host wears its emblem. */}
              <g opacity={0.95}>
                <circle cx={SIGIL_X + SIGIL_BOX / 2} cy={0} r={7} fill="none" stroke="rgb(var(--color-danger))" strokeWidth={1} />
                <line x1={SIGIL_X + SIGIL_BOX / 2 - 10} y1={0} x2={SIGIL_X + SIGIL_BOX / 2 + 10} y2={0} stroke="rgb(var(--color-danger))" strokeWidth={1} />
                <line x1={SIGIL_X + SIGIL_BOX / 2} y1={-10} x2={SIGIL_X + SIGIL_BOX / 2} y2={10} stroke="rgb(var(--color-danger))" strokeWidth={1} />
                <circle cx={SIGIL_X + SIGIL_BOX / 2} cy={0} r={2} fill="rgb(var(--color-danger))">
                  <animate attributeName="opacity" values="1;0.3;1" dur="1.1s" repeatCount="indefinite" />
                </circle>
              </g>

              {/* Name / IP in the same slots as a real card. */}
              <text x={TEXT_X} y={-6.5} fontSize={NAME_SIZE} fill="#ff5c72" textAnchor="start" style={{ fontFamily: MONO, fontWeight: 600 }}>
                ⌁ ECHO
              </text>
              <text x={TEXT_X} y={9} fontSize="7" fill="#ff5c72" textAnchor="start" style={{ fontFamily: MONO, letterSpacing: 0.4 }}>
                {mapMark.ip}
              </text>
              {/* Where a host shows its security bar, the phantom shows why it
                  is not one: a dead hop count. */}
              <text x={TEXT_X} y={15.5} fontSize="6.5" fill="#b83" textAnchor="start" style={{ fontFamily: MONO, letterSpacing: 0.3 }}>
                ttl=0 · no route
              </text>

              {/* Dashed red border last — 'not a solid node', gently pulsing. */}
              <rect x={CARD_X} y={CARD_Y} width={CARD_W} height={CARD_H} fill="none" stroke="rgb(var(--color-danger))" strokeWidth={1} strokeDasharray="4 3">
                <animate attributeName="opacity" values="0.9;0.5;0.9" dur="1.6s" repeatCount="indefinite" />
              </rect>
            </g>
          )}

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
                <circle cx={px} cy={py} r={7} fill="rgb(var(--color-danger))" opacity={0.95}>
                  <title>INVESTIGATOR — tracing your hops</title>
                </circle>
                <circle
                  cx={px}
                  cy={py}
                  r={12}
                  fill="none"
                  stroke="rgb(var(--color-danger))"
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

          {/* ── Other operators on the wire ─────────────────────────────────
              A directional mark with a wake, not an anonymous dot: you can see
              which way they're headed, who they are, and whether they're
              neutral traffic (cover you can hide inside) or a rival racing you
              to a contract. See engine/AgentEngine. */}
          {sensorContacts.map((contact) => {
            const npc = contact.npc;
            const i = npcs.indexOf(npc);
            const a = serverById.get(npc.currentNodeId);
            const b = serverById.get(npc.targetNodeId);
            if (!a || !b) return null;
            // Hide NPCs that move through fog — only show drift between nodes
            // the player has at least sensed as ghosts.
            const aSeen = discoveredSet.has(a.id) || ghosts.has(a.id);
            const bSeen = discoveredSet.has(b.id) || ghosts.has(b.id);
            if (!aSeen || !bSeen) return null;
            const at = (t: number) => ({
              x: a.x + (b.x - a.x) * t,
              y: a.y + (b.y - a.y) * t,
            });
            const p = at(npc.progress);
            const angle =
              (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
            // Everything below is what the MONITOR resolves, not what's true:
            // an unresolved contact is a steel blip with no name and no stance.
            const racing = contact.stance === 'racing';
            const unresolved = contact.stance === null;
            // A HUNTER is racing at your own gateway — somebody accepted a
            // bounty on you. Distinct from a rival racing a contract: the
            // destination is you. Their handle is known from the contract that
            // named them, not read off the wire, so the monitor never masks it.
            const hunter = npc.raceTargetId === 'gateway';
            // GHOST_7 haunt — after nemesis is contacted + hostility ≥ 40
            // the first NPC carries her signature.
            const haunted =
              nemesisContacted && hostility >= 40 && i === 1 && !unresolved;
            const color = haunted || hunter
              ? '#ff3355'
              : unresolved
                ? '#5f7488'
                : racing
                  ? 'rgb(var(--color-warn))'
                  : '#7ec8ff';
            const raceTarget = contact.raceTargetId
              ? serverById.get(contact.raceTargetId)
              : undefined;
            const eta =
              SensorEngine.readsIntent(sensorLevel) && npc.raceMissionId
                ? rivalEtaFor(npc.raceMissionId)
                : null;
            return (
              <g key={npc.id} pointerEvents="none">
                {/* Lead line to whatever they're racing for — the threat is
                    the destination, not the dot. */}
                {(racing || hunter) && raceTarget && (
                  <line
                    x1={p.x}
                    y1={p.y}
                    x2={raceTarget.x}
                    y2={raceTarget.y}
                    stroke={color}
                    strokeWidth={0.9}
                    strokeDasharray="2 6"
                    opacity={0.45}
                  />
                )}
                {/* Wake — three fading marks behind, so direction reads at a
                    glance without animation. */}
                {[0.07, 0.14, 0.21].map((back, k) => {
                  const t = npc.progress - back;
                  if (t <= 0) return null;
                  const q = at(t);
                  return (
                    <circle
                      key={k}
                      cx={q.x}
                      cy={q.y}
                      r={2.2 - k * 0.5}
                      fill={color}
                      opacity={0.3 - k * 0.08}
                    />
                  );
                })}
                <g transform={`translate(${p.x} ${p.y}) rotate(${angle})`}>
                  {/* Arrowhead pointing along travel. */}
                  <path
                    d="M -5.5 -4.2 L 6 0 L -5.5 4.2 L -2.6 0 Z"
                    fill={color}
                    opacity={0.95}
                  />
                  {haunted && (
                    <circle
                      cx={0}
                      cy={0}
                      r={9}
                      fill="none"
                      stroke={color}
                      strokeWidth={1}
                      opacity={0.6}
                    >
                      <animate
                        attributeName="r"
                        values="6;16;6"
                        dur="1.2s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.6;0;0.6"
                        dur="1.2s"
                        repeatCount="indefinite"
                      />
                    </circle>
                  )}
                </g>
                <text
                  x={p.x}
                  y={p.y - 9}
                  fontSize="6.5"
                  fill={color}
                  textAnchor="middle"
                  opacity={contact.handle || hunter ? 0.85 : 0.6}
                  style={{ fontFamily: MONO, letterSpacing: 0.6 }}
                >
                  {hunter ? `⚑ ${npc.handle}` : (contact.handle ?? '· · ·')}
                  {(racing || hunter) && eta != null ? ` ▸ ${eta}t` : ''}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Info panel. The hovered-node readout renders as an OVERLAY on top of
          the route summary rather than replacing it — swapping the content
          changed this panel's height, which resized the flex-1 map above it,
          rescaled the SVG, and slid the node out from under the cursor. That
          fired mouseleave → panel grew back → mouseenter → flicker loop. */}
      <div className="relative mt-2 shrink-0 min-h-[64px] max-h-[240px] overflow-y-auto border border-border bg-background px-2 py-1.5 flex flex-col justify-center">
        {session?.connected ? (
          <SessionStatus />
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
            onCold={() => {
              SoundEngine.uiClick();
              openCold(targetServer.id);
            }}
            onColdStart={() => {
              SoundEngine.scannerProbe();
              const tick = useNetworkStore.getState().currentTick;
              const { job, reason } = usePlayerStore
                .getState()
                .startColdJob(targetServer.id, tick);
              if (job) {
                useUIStore.getState().pushToast({
                  kind: 'info',
                  title: 'RECONSTRUCTION STARTED',
                  body: `Assembling an offline image of ${targetServer.name} — ${job.doneTick - tick}t. No trace runs; heat +${IMAGE_PULL_HEAT}.`,
                  ttl: 5000,
                });
              } else if (reason === 'queue_full') {
                useUIStore.getState().pushToast({
                  kind: 'warning',
                  title: 'RECON QUEUE FULL',
                  body: 'Your rig is already reconstructing all it can at once. Wait for one to finish.',
                  ttl: 5000,
                });
              }
            }}
            knownAgents={knownAgents}
          />
        ) : route.length === 1 ? (
          <div className="flex items-center justify-between text-[11px]">
            <div>
              <span className="text-muted">ROUTE</span>{' '}
              <span className="text-primary tracking-widest">
                gateway · no hops yet
              </span>
            </div>
            <div className="text-accent tracking-widest text-[10px] animate-pulse">
              click one more node to enable [ CONNECT ]
            </div>
          </div>
        ) : (
          <div className="text-muted text-[11px] tracking-widest">
            click a known node to start a bounce route · click a [?] ghost to
            probe it · drag a node to rearrange the map · drag empty space or
            two-finger scroll to pan · pinch or ctrl+scroll to zoom
          </div>
        )}

        {/* Hover readout — absolutely positioned so it never changes the
            panel's height (and therefore never resizes the map). */}
        {!session?.connected && hoveredServer && (
          <div className="absolute inset-0 z-10 bg-background px-2 py-1.5 flex flex-col justify-center">
            <ServerInfo
              server={hoveredServer}
              isGhost={
                !discoveredSet.has(hoveredServer.id) &&
                ghosts.has(hoveredServer.id)
              }
              isProbing={probe?.serverId === hoveredServer.id}
              knownAgents={knownAgents}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A 5-notch meter where everything above `base` — i.e. what hardening added
 * since the world shipped this host — renders amber instead of accent.
 */
function Pips({
  value,
  base,
  on,
  off,
}: {
  value: number;
  base: number;
  on: string;
  off: string;
}) {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => {
        const filled = i < value;
        const added = filled && i >= base;
        return (
          <span
            key={i}
            style={{
              color: added ? 'rgb(var(--color-warn))' : filled ? 'rgb(var(--color-accent))' : '#2a3446',
            }}
          >
            {filled ? on : off}
          </span>
        );
      })}
    </>
  );
}

function ServerInfo({
  server,
  isGhost,
  isProbing,
  knownAgents,
}: {
  server: WorldServer;
  isGhost: boolean;
  isProbing: boolean;
  /** Operators the traffic monitor resolves well enough to name. */
  knownAgents: NpcAgent[];
}) {
  const currentTick = useGameStore((s) => s.clock.tick);
  const hopHistogram = useNemesisStore((s) => s.hopHistogram);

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

  // The card on the map already telegraphs world state via chips. The detail
  // row has to say the same things, or the map looks like it knows something
  // the dossier doesn't.
  const hardenDeltas: string[] = [];
  if (baseline) {
    if (server.proxies > baseline.proxies) {
      hardenDeltas.push(`proxy ${baseline.proxies}→${server.proxies}`);
    }
    if (server.passwordStrength > baseline.passwordStrength) {
      hardenDeltas.push(
        `pw ${baseline.passwordStrength}→${server.passwordStrength}`,
      );
    }
    if (server.securityLevel > baseline.securityLevel) {
      hardenDeltas.push(`sec ${baseline.securityLevel}→${server.securityLevel}`);
    }
  }
  const footholdLeft = BackdoorEngine.remainingTicks(
    server.backdoor,
    currentTick,
  );
  const badges: Array<{ label: string; color: string; title: string }> = [];
  if (server.hacked) {
    badges.push({
      label: '⌁ BREACHED',
      color: 'rgb(var(--color-primary))',
      title: 'You have owned this box before.',
    });
  }
  if (reinforced) {
    badges.push({
      label: `✚ HARDENED · ${hardenDeltas.join(' · ')}`,
      color: 'rgb(var(--color-warn))',
      title: 'This host tightened up after a breach. It decays back over time.',
    });
  }
  if (BackdoorEngine.isLive(server.backdoor, currentTick)) {
    badges.push({
      label: `⌂ FOOTHOLD · ${footholdLeft}t`,
      color: 'rgb(var(--color-primary))',
      title:
        're-entry skips the proxy + password bypass. Scrub your logs here to keep it.',
    });
  }
  const here = AgentEngine.agentsAt(knownAgents, server.id);
  const rivalHere = here.find((n) => AgentEngine.stanceOf(n) === 'racing');
  const neutralHere = here.find((n) => AgentEngine.stanceOf(n) === 'drifting');
  if (rivalHere) {
    badges.push({
      label: `⚠ RIVAL · ${rivalHere.handle}`,
      color: 'rgb(var(--color-warn))',
      title: `${rivalHere.handle} is racing you to a contract. Route through here and they clock you — the trace runs ${Math.round(AgentEngine.TIPOFF_PER_HOP * 100)}% hotter.`,
    });
  } else if (neutralHere) {
    badges.push({
      label: `◈ COVER · ${neutralHere.handle}`,
      color: '#7ec8ff',
      title: `${neutralHere.handle} is working this node. Bounce through it and you ride their noise: −${Math.round(AgentEngine.COVER_PER_HOP * 100)}% trace, and the hop takes no fingerprint wear. Perishable — they drift on.`,
    });
  }

  const usedCount = hopHistogram[server.id] ?? 0;
  if (isHopMonitored(server.id, hopHistogram)) {
    badges.push({
      label: `◉ WATCHED · ${usedCount}× · +${Math.round(hopTracePenalty(server.id, hopHistogram) * 100)}% trace`,
      color: '#ff3355',
      title:
        'Fingerprinted from repeated use — routing through here speeds the trace by that much. Route around it and it cools off.',
    });
  } else if (usedCount > 0) {
    // The warning has to arrive BEFORE the penalty, or the threshold feels
    // like an ambush.
    badges.push({
      label: `◐ USED · ${usedCount}/${MONITOR_THRESHOLD}×`,
      color: heatColor(hopWear(server.id, hopHistogram)),
      title: `Routed through ${usedCount}× — at ${MONITOR_THRESHOLD}× this hop gets fingerprinted and starts speeding the trace.`,
    });
  }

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
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              className="text-[10px] tracking-widest"
              style={{ color: SECTOR_META[server.sector].accent }}
            >
              {SECTOR_META[server.sector].glyph}{' '}
              {SECTOR_META[server.sector].label}
            </span>
            {badges.map((b) => (
              <span
                key={b.label}
                title={b.title}
                className="text-[9px] tracking-widest border px-1 py-px"
                style={{ color: b.color, borderColor: b.color }}
              >
                {b.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-4 text-muted text-[10px]">
        {/* These meters show the CURRENT values, hardening included. The notches
            a breach added are amber so the delta is obvious at a glance. */}
        <span title={reinforced ? 'Amber notches were added by hardening' : undefined}>
          SEC{' '}
          <span className="tracking-widest">
            <Pips
              value={server.securityLevel}
              base={baseline?.securityLevel ?? server.securityLevel}
              on="■"
              off="□"
            />
          </span>
        </span>
        <span title={reinforced ? 'Amber notches were added by hardening' : undefined}>
          PROXY{' '}
          <span className="tracking-widest">
            <Pips
              value={server.proxies}
              base={baseline?.proxies ?? server.proxies}
              on="●"
              off="○"
            />
          </span>
        </span>
        <span className="uppercase">{server.owner}</span>
      </div>
    </div>
  );
}

/** One defence layer in the recon read: present/absent, with its level once the
 * scanner is good enough to see the number (#156). */
function DefChip({
  on,
  label,
  level,
  danger,
}: {
  on: boolean;
  label: string;
  level?: number;
  danger?: boolean;
}) {
  const color = on ? (danger ? 'rgb(var(--color-danger))' : 'rgb(var(--color-primary))') : 'rgb(var(--color-muted))';
  return (
    <span style={{ color }} className="tracking-widest">
      {on ? '●' : '○'} {label}
      {on && level != null ? ` ${level}` : ''}
    </span>
  );
}

function RouteSummary({
  target,
  route,
  canConnect,
  onConnect,
  onPhish,
  onCold,
  onColdStart,
  knownAgents,
}: {
  target: WorldServer;
  route: string[];
  canConnect: boolean;
  onConnect: () => void;
  onPhish: () => void;
  onCold: () => void;
  onColdStart: () => void;
  /** Operators the traffic monitor resolves well enough to plan around. */
  knownAgents: NpcAgent[];
}) {
  // Intel is uncertain until you invest — a fresh scan only hints, and it
  // sharpens with scanner level, phishing the maintainer, or having breached it.
  // Phished intel is the sharpest but perishable — it rotates on a T-minus.
  const scannerLevel = usePlayerStore((s) => s.hardware.scanner);
  const currentTick = useNetworkStore((s) => s.currentTick);
  // Card auth is a property of (host, world seed); whether it will actually be
  // used also depends on whether you are carrying a card.
  const cardWorldSeed = useNetworkStore((s) => s.worldSeed);
  const holdsAnyCard = usePlayerStore((s) =>
    s.vault.some((a) => a.kind === 'code_card' && !a.used && a.identityId),
  );
  const coldEnabled = useUIStore((s) => s.coldApproach);
  const coldHeld = usePlayerStore((s) =>
    s.coldImages.find((i) => i.serverId === target.id),
  );
  const coldJob = usePlayerStore((s) =>
    s.coldJobs.find((j) => j.serverId === target.id),
  );
  const coldJobRemaining = coldJob ? Math.max(0, coldJob.doneTick - currentTick) : 0;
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

  // What reusing hops costs this run — the same number TraceEngine will apply.
  const hopHistogram = useNemesisStore((s) => s.hopHistogram);
  const wearMult = routeFamiliarityMultiplier(route, hopHistogram);
  const wornHops = route.filter((id) => isHopMonitored(id, hopHistogram)).length;

  // ...and what the other operators on your route are worth, right now. Only
  // contacts the traffic monitor actually resolves are quoted — the effect
  // itself applies either way, you just can't plan for what you can't see.
  // Hops carrying a live foothold slow the trace further (routeMitigation).
  const servers = useNetworkStore((s) => s.servers);
  const tick = useNetworkStore((s) => s.currentTick);
  const credentials = usePlayerStore((s) => s.credentials);
  // Controlled = a live foothold OR a held credential — the same rule startHack
  // applies, so the quoted count is the count that lands.
  const controlledHops = route
    .slice(1, -1)
    .filter((id) =>
      TraceEngine.hopControlled(
        servers.find((s) => s.id === id)?.backdoor,
        credentials.find((c) => c.serverId === id),
        tick,
      ),
    ).length;

  const covered = AgentEngine.coveredHops(route, knownAgents);
  const tipped = AgentEngine.tippedHops(route, knownAgents);
  const coverMult = AgentEngine.coverMultiplier(route, knownAgents);

  // Loadout budget gates CONNECT; the picker itself renders below the RECON line.
  const { overBudget, slotsUsed, cap } = useLoadoutBudget();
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
        {/* The price of a familiar bounce, quoted before you commit to it. */}
        {wearMult > 1 ? (
          <span
            className="ml-2"
            style={{ color: heatColor((wearMult - 1) * 2.5) }}
            title={`${wornHops} worn hop${wornHops === 1 ? '' : 's'} in this route — the FSB has them fingerprinted, so the trace runs ${Math.round((wearMult - 1) * 100)}% faster. Swap them out and they cool off.`}
          >
            ⚠ TRACE ×{wearMult.toFixed(2)}
          </span>
        ) : (
          <span
            className="ml-2 text-primary/60"
            title="No fingerprinted hops in this route — the trace runs at base speed."
          >
            ✓ FRESH ROUTE
          </span>
        )}
        {/* Who else is on your route right now — perishable, so it's quoted
            right next to the CONNECT button. */}
        {covered.length > 0 && (
          <span
            className="ml-2 text-accent"
            title={`${covered.length} hop${covered.length === 1 ? '' : 's'} running inside another operator's traffic: slower trace, and those hops take no fingerprint wear. They move on in a few ticks.`}
          >
            ◈ COVER ×{coverMult.toFixed(2)}
          </span>
        )}
        {/* Relays you still hold — today's target is tomorrow's cover. */}
        {controlledHops > 0 && (
          <span
            className="ml-2 text-primary/80"
            title={`${controlledHops} hop${controlledHops === 1 ? '' : 's'} on this route you control (a live foothold or a held credential), so you can bend their logging on the way through — the trace runs far slower. A random hop barely helps. Expires with the foothold/credential.`}
          >
            ⌂ CONTROLLED ×{controlledHops}
          </span>
        )}
        {tipped.length > 0 && (
          <span
            className="ml-2 text-warn"
            title={`You're bouncing through ${tipped.length} node${tipped.length === 1 ? '' : 's'} held by a rival racing you. They'll make you on the way past.`}
          >
            ⚠ MADE ×{coverMult.toFixed(2)}
          </span>
        )}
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
        {/* The expert path. Opt-in, and absent entirely when it is switched
            off — a control you cannot use is worse than no control. The button
            is stateful: a ready image opens, a reconstruction in flight shows
            its T-minus, and an un-imaged host starts a scan. */}
        {coldEnabled && ColdEngine.hasImage(target) &&
          (coldJob ? (
            <span
              title={`Your rig is reconstructing an image of this host — ${coldJobRemaining}t left. No trace; a better scanner reconstructs faster and deeper.`}
              className="px-3 py-1 text-[11px] tracking-[0.3em] uppercase border border-border-hot text-trace-warm"
            >
              [ RECON {coldJobRemaining}t ]
            </span>
          ) : (
            <button
              type="button"
              onClick={coldHeld ? onCold : onColdStart}
              title={
                coldHeld
                  ? `Resume the offline image — ${coldHeld.found.length} flaw${coldHeld.found.length === 1 ? '' : 's'} logged, noise ${coldHeld.noise}`
                  : 'Reconstruct an offline image of this host from what leaks — a background scan (no trace, costs heat). How complete it is depends on your scanner.'
              }
              className={[
                'px-3 py-1 text-[11px] tracking-[0.3em] uppercase border',
                coldHeld
                  ? 'border-primary text-primary hover:bg-primary hover:text-background'
                  : 'border-accent/70 text-accent hover:bg-accent hover:text-background',
              ].join(' ')}
            >
              {coldHeld ? `[ ENUM ${coldHeld.found.length} ]` : '[ RECON ]'}
            </button>
          ))}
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
          <span className="text-vance ml-1" title="Phished credentials rotate — use them before they go cold">
            · intel ~{intelTminus}t
          </span>
        )}
      </div>
      {/* Defence recon (#156) — recon buys information. The scanner axis reveals
          the target's defences in tiers: which layers exist → their exact levels
          → live sentinel/monitor status, so you arrive with the right loadout. */}
      {(() => {
        const recon = ReconEngine.reconFor(target, scannerLevel);
        if (!recon.types) return null;
        const t = recon.types;
        return (
          <div className="text-[10px] border-l-2 border-primary/40 bg-primary/5 pl-2 pr-1 py-1">
            <span className="text-primary tracking-widest">◈ DEFENCES</span>{' '}
            <span className="text-muted">
              [scanner L{scannerLevel}
              {recon.levels ? ` · SEC ${recon.levels.security}` : ''}]
            </span>
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
              <DefChip on={t.proxy} label="PROXY" level={recon.levels?.proxies} />
              <DefChip on={t.auth} label="AUTH" level={recon.levels?.auth} />
              <DefChip on={t.monitor} label="MONITOR" />
              <DefChip on={t.sentinel} label="SENTINEL" danger />
            </div>
            {/* Card auth is telegraphed BEFORE the breach so "go and find whose
                card it is first" is a plan you can form rather than a surprise
                you eat — the same courtesy the Cold Approach and Phishing get. */}
            {CardEngine.usesCardAuth(target, cardWorldSeed) && (
              <div className="mt-0.5 text-[9px] text-trace-warm">
                ⚿ CARD AUTH — its login asks for one cell of a staff code card.
                {holdsAnyCard
                  ? ' You are carrying one; it will be used.'
                  : ' Without one you break in the hard way.'}
              </div>
            )}
            {recon.live ? (
              <div className="mt-0.5 text-[9px]">
                {recon.live.sentinel ? (
                  <span className="text-danger">
                    ⚠ SENTINEL LIVE — bring an AI-Disrupter or phish the maintainer first
                  </span>
                ) : (
                  <span className="text-primary/70">✓ no adaptive sentinel here</span>
                )}
                <span className="text-muted"> · a rotating monitor sweeps its screens</span>
              </div>
            ) : (
              <div className="mt-0.5 text-[9px] text-muted">
                {recon.tier === 1
                  ? 'upgrade the scanner → exact defence levels, then live sentinel status'
                  : 'upgrade the scanner → live sentinel / monitor status'}
              </div>
            )}
          </div>
        );
      })()}
      {/* Loadout — bring your kit within the gateway's slot cap. Answering the
          archetype (which tools to bring) now costs a slot. */}
      <LoadoutPicker target={target} />
    </div>
  );
}

function SessionStatus() {
  const session = useNetworkStore((s) => s.session)!;
  // The FOURTH surface that reads the trace, and the one that would have
  // defeated the whole instrument gate: this panel sits in a window behind the
  // hack overlay and stays readable after a bail. Found by driving the real app,
  // not by any unit test — so it goes through the same engine as the other three.
  const fidelity = usePlayerStore((s) => s.traceFidelity());
  const pct = session.traceProgress;
  return (
    <div className="text-[11px]">
      <div className="flex items-center justify-between">
        <span className="text-danger tracking-widest">
          ⟁ ACTIVE CONNECTION · PHASE: {session.phase.toUpperCase()}
        </span>
        <span className="text-muted">
          TRACE {TraceReadout.label(pct, fidelity)}
        </span>
      </div>
      <div className="h-1 mt-1 bg-background border border-border overflow-hidden">
        <div
          className="h-full bg-danger"
          style={{
            width: `${Math.round(TraceReadout.displayFraction(pct, fidelity) * 100)}%`,
            transition: 'width 0.4s linear',
          }}
        />
      </div>
    </div>
  );
}
