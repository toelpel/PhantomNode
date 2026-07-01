import { type ReactNode, useCallback, useRef } from 'react';
import type { WindowState } from '../../types/game';
import { useGameStore } from '../../store/gameStore';
import { SoundEngine } from '../../engine/SoundEngine';

interface WindowProps {
  windowState: WindowState;
  onClose: () => void;
  onFocus: () => void;
  children: ReactNode;
}

/**
 * Reads the current CSS `zoom` from <html>. The pointer event clientX/Y are
 * reported in *unzoomed* pixels, but the window's `left/top` and `width/height`
 * are in CSS pixels that get magnified by the zoom factor. Without dividing by
 * zoom, every pixel of cursor movement becomes `zoom` pixels of motion — so on
 * a 4K monitor (zoom = 2.4) the window flies offscreen and the runaway
 * re-renders can lock the tab. Reading on demand keeps it cheap and correct
 * even when the user resizes mid-drag.
 */
function getZoom(): number {
  const z = parseFloat(getComputedStyle(document.documentElement).zoom || '1');
  return Number.isFinite(z) && z > 0 ? z : 1;
}

const MIN_W = 280;
const MIN_H = 160;

export function Window({
  windowState,
  onClose,
  onFocus,
  children,
}: WindowProps) {
  const moveWindow = useGameStore((s) => s.moveWindow);
  const resizeWindow = useGameStore((s) => s.resizeWindow);
  const minimizeWindow = useGameStore((s) => s.minimizeWindow);
  const activeApp = useGameStore((s) => s.activeApp);

  // Latest window geometry, used inside pointer handlers without re-binding
  // them when the state updates. Without these refs we'd close over stale
  // values mid-drag and the math would diverge.
  const geom = useRef(windowState);
  geom.current = windowState;

  const dragState = useRef<{
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    zoom: number;
    pointerId: number;
  } | null>(null);

  const resizeState = useRef<{
    startClientX: number;
    startClientY: number;
    startW: number;
    startH: number;
    zoom: number;
    pointerId: number;
  } | null>(null);

  const onDragPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      // Don't start a drag from interactive controls inside the title bar
      const t = e.target as HTMLElement;
      if (t.closest('button, input, a, select, textarea')) return;
      e.preventDefault();
      onFocus();
      dragState.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: geom.current.x,
        startY: geom.current.y,
        zoom: getZoom(),
        pointerId: e.pointerId,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [onFocus],
  );

  const onDragPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = dragState.current;
      if (!s || s.pointerId !== e.pointerId) return;
      const dx = (e.clientX - s.startClientX) / s.zoom;
      const dy = (e.clientY - s.startClientY) / s.zoom;
      // Clamp to viewport — keep at least the title bar reachable.
      const vw = window.innerWidth / s.zoom;
      const vh = window.innerHeight / s.zoom;
      const nx = Math.max(
        -(geom.current.width - 80),
        Math.min(vw - 40, s.startX + dx),
      );
      const ny = Math.max(0, Math.min(vh - 28, s.startY + dy));
      if (nx !== geom.current.x || ny !== geom.current.y) {
        moveWindow(geom.current.id, nx, ny);
      }
    },
    [moveWindow],
  );

  const onDragPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = dragState.current;
      if (!s || s.pointerId !== e.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      dragState.current = null;
    },
    [],
  );

  const onResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      onFocus();
      resizeState.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startW: geom.current.width,
        startH: geom.current.height,
        zoom: getZoom(),
        pointerId: e.pointerId,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [onFocus],
  );

  const onResizePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = resizeState.current;
      if (!s || s.pointerId !== e.pointerId) return;
      const dx = (e.clientX - s.startClientX) / s.zoom;
      const dy = (e.clientY - s.startClientY) / s.zoom;
      const w = Math.max(MIN_W, s.startW + dx);
      const h = Math.max(MIN_H, s.startH + dy);
      if (w !== geom.current.width || h !== geom.current.height) {
        resizeWindow(geom.current.id, w, h);
      }
    },
    [resizeWindow],
  );

  const onResizePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = resizeState.current;
      if (!s || s.pointerId !== e.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      resizeState.current = null;
    },
    [],
  );

  if (windowState.minimized) return null;

  const isActive = activeApp === windowState.id;
  const titleColor = isActive ? 'text-primary' : 'text-muted';

  return (
    <div
      onMouseDown={onFocus}
      style={{
        position: 'absolute',
        left: windowState.x,
        top: windowState.y,
        width: windowState.width,
        height: windowState.height,
        zIndex: windowState.zIndex,
        boxShadow: isActive
          ? 'inset 0 0 0 1px rgba(0,255,136,0.20)'
          : undefined,
      }}
      className="bg-surface border border-border font-mono text-text flex flex-col select-none"
    >
      <div
        onPointerDown={onDragPointerDown}
        onPointerMove={onDragPointerMove}
        onPointerUp={onDragPointerUp}
        onPointerCancel={onDragPointerUp}
        className="flex items-center justify-between h-7 px-2 cursor-move flex-shrink-0 touch-none"
        style={{
          background: '#0d1117',
          borderBottom: '1px solid #1e2430',
        }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              SoundEngine.uiClick();
              onClose();
            }}
            className="w-[8px] h-[8px] hover:opacity-100 opacity-90"
            style={{ background: '#ff3355' }}
            aria-label="Close"
          />
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              SoundEngine.uiClick();
              minimizeWindow(windowState.id);
            }}
            className="w-[8px] h-[8px] hover:opacity-100 opacity-90"
            style={{ background: '#ffaa00' }}
            aria-label="Minimize"
          />
          <span
            className="w-[8px] h-[8px] opacity-60"
            style={{ background: '#00ff88' }}
            aria-hidden="true"
          />
        </div>
        <span
          className={`${titleColor} font-display text-[11px] font-semibold tracking-[0.18em] uppercase pointer-events-none`}
        >
          {windowState.title}
        </span>
        <span className="text-[9px] text-muted tracking-widest min-w-[40px] text-right pointer-events-none">
          {windowState.app}
        </span>
      </div>
      <div className="flex-1 overflow-auto p-3 text-xs bg-surface">
        {children}
      </div>

      {/* Resize handle — bottom-right corner */}
      <div
        onPointerDown={onResizePointerDown}
        onPointerMove={onResizePointerMove}
        onPointerUp={onResizePointerUp}
        onPointerCancel={onResizePointerUp}
        title="Drag to resize"
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-10 touch-none"
        style={{
          background:
            'linear-gradient(135deg, transparent 0%, transparent 50%, #1e2430 50%, #1e2430 60%, transparent 60%, transparent 70%, #1e2430 70%, #1e2430 80%, transparent 80%)',
        }}
      />
    </div>
  );
}
