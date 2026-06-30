import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useNetworkStore } from '../../store/networkStore';
import { getServerById } from '../../data/servers';

const POS_KEY = 'phantomnode_tracehud_pos_v1';
const HUD_WIDTH = 288; // matches w-72
const HUD_HEIGHT = 96; // approx, only used for viewport clamping
const NEWS_TICKER_HEIGHT = 22;

function getZoom(): number {
  const z = parseFloat(getComputedStyle(document.documentElement).zoom || '1');
  return Number.isFinite(z) && z > 0 ? z : 1;
}

function defaultPos(): { x: number; y: number } {
  const vw = window.innerWidth / getZoom();
  return { x: Math.max(0, vw - HUD_WIDTH - 16), y: NEWS_TICKER_HEIGHT + 8 };
}

function loadPos(): { x: number; y: number } | null {
  try {
    const raw = localStorage.getItem(POS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (typeof p?.x === 'number' && typeof p?.y === 'number') return p;
  } catch {
    /* ignore */
  }
  return null;
}

function savePos(p: { x: number; y: number }) {
  try {
    localStorage.setItem(POS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export function TraceHUD() {
  const session = useNetworkStore((s) => s.session);
  const trace = useNetworkStore((s) => s.trace);
  const route = useNetworkStore((s) =>
    s.session ? s.session.bounceRoute : s.selectedRoute,
  );
  const tick = useGameStore((s) => s.clock.tick);

  const [pos, setPos] = useState<{ x: number; y: number }>(
    () => loadPos() ?? defaultPos(),
  );
  const posRef = useRef(pos);
  posRef.current = pos;

  // Re-clamp on viewport resize so the HUD never strands offscreen.
  useEffect(() => {
    const onResize = () => {
      const z = getZoom();
      const vw = window.innerWidth / z;
      const vh = window.innerHeight / z;
      const cx = Math.min(Math.max(0, posRef.current.x), vw - 40);
      const cy = Math.min(Math.max(0, posRef.current.y), vh - 28);
      if (cx !== posRef.current.x || cy !== posRef.current.y) {
        const next = { x: cx, y: cy };
        setPos(next);
        savePos(next);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const dragState = useRef<{
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    zoom: number;
    pointerId: number;
    moved: boolean;
  } | null>(null);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragState.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: posRef.current.x,
        startY: posRef.current.y,
        zoom: getZoom(),
        pointerId: e.pointerId,
        moved: false,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = dragState.current;
      if (!s || s.pointerId !== e.pointerId) return;
      const dx = (e.clientX - s.startClientX) / s.zoom;
      const dy = (e.clientY - s.startClientY) / s.zoom;
      if (!s.moved && Math.abs(dx) + Math.abs(dy) > 2) s.moved = true;
      const vw = window.innerWidth / s.zoom;
      const vh = window.innerHeight / s.zoom;
      const nx = Math.max(
        -(HUD_WIDTH - 80),
        Math.min(vw - 40, s.startX + dx),
      );
      const ny = Math.max(0, Math.min(vh - 28, s.startY + dy));
      if (nx !== posRef.current.x || ny !== posRef.current.y) {
        setPos({ x: nx, y: ny });
      }
    },
    [],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = dragState.current;
      if (!s || s.pointerId !== e.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      if (s.moved) savePos(posRef.current);
      dragState.current = null;
    },
    [],
  );

  const onDoubleClick = useCallback(() => {
    const next = defaultPos();
    setPos(next);
    savePos(next);
  }, []);

  const target = session ? getServerById(session.targetServerId) : null;
  const targetIp = target?.ip ?? '--.--.--.--';

  const active = session?.connected ? session.traceProgress : 0;
  const passive = trace.active ? trace.progress : 0;
  const danger = active >= 70 || passive >= 40;

  const heat = Math.min(99, Math.floor(tick / 200));

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      title="Drag to move · double-click to reset"
      style={{
        position: 'fixed',
        left: pos.x,
        top: pos.y,
        width: HUD_WIDTH,
        height: HUD_HEIGHT,
        zIndex: 9998,
        cursor: 'move',
        touchAction: 'none',
      }}
      className="font-mono text-[10px] select-none phosphor"
    >
      <div
        className="border bg-surface/90 backdrop-blur-sm p-2.5"
        style={{
          borderColor: danger ? '#ff3355' : '#1e2430',
          boxShadow: danger
            ? '0 0 12px rgba(255,51,85,0.4)'
            : '0 0 0 1px rgba(0,255,136,0.08)',
        }}
      >
        <div className="flex items-center justify-between mb-1.5">
          <span
            className={
              danger
                ? 'text-danger glow-text-red glitch tracking-[0.3em] font-bold'
                : 'text-primary tracking-[0.3em] font-bold'
            }
          >
            TRACE
          </span>
          <span className="text-muted tracking-wider">target: {targetIp}</span>
        </div>

        <Row label="ACTIVE" value={active} danger={active >= 70} />
        <Row label="PASSIV" value={passive} danger={passive >= 40} />

        <div className="flex items-center justify-between mt-1.5 text-muted tracking-wider">
          <span>HOPS {route.length}/8</span>
          <span>HEAT {heat.toString().padStart(2, '0')}</span>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  danger = false,
}: {
  label: string;
  value: number;
  danger?: boolean;
}) {
  const pct = Math.round(value);
  return (
    <div className="mb-1">
      <div className="flex items-center justify-between mb-0.5">
        <span className="text-muted">{label}</span>
        <span className={danger ? 'text-danger' : 'text-accent'}>
          {pct.toString().padStart(2, '0')}%
        </span>
      </div>
      <div className="h-1 bg-background border border-border overflow-hidden">
        <div
          className={danger ? 'h-full bg-danger' : 'h-full bg-primary'}
          style={{ width: `${pct}%`, transition: 'width 0.5s linear' }}
        />
      </div>
    </div>
  );
}
