import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { WindowState } from '../../types/game';
import { useGameStore } from '../../store/gameStore';
import { SoundEngine } from '../../engine/SoundEngine';
import {
  contentRect,
  desktopRect,
  readZoom,
  rectForZone,
  zoneFor,
  type Rect,
  type SnapZone,
} from './layout';

interface WindowProps {
  windowState: WindowState;
  onClose: () => void;
  onFocus: () => void;
  children: ReactNode;
}

/**
 * The pointer event clientX/Y are reported in *unzoomed* pixels, but the
 * window's `left/top` and `width/height` are in CSS pixels that get magnified
 * by the `zoom` from `useScreenZoom`. Without dividing by zoom, every pixel of
 * cursor movement becomes `zoom` pixels of motion — so on a 4K monitor
 * (zoom = 2.4) the window flies offscreen and the runaway re-renders can lock
 * the tab. Reading on demand keeps it cheap and correct even when the user
 * resizes mid-drag.
 */
const getZoom = readZoom;

const MIN_W = 280;
const MIN_H = 160;

/** Which dimensions a given grip edits. */
type Grip = 'se' | 'e' | 's';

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

  // Live snap-zone preview. Purely visual — the commit happens on pointerup.
  const [snapPreview, setSnapPreview] = useState<Rect | null>(null);

  // Latest window geometry, used inside pointer handlers without re-binding
  // them when the state updates. Without these refs we'd close over stale
  // values mid-drag and the math would diverge.
  const geom = useRef(windowState);
  // Written in a layout effect, not in render — see useRef note above. Layout
  // rather than passive is load-bearing here: a passive effect lands after
  // paint, which would leave `pointermove` reading last frame's geometry.
  useLayoutEffect(() => {
    geom.current = windowState;
  });

  const dragState = useRef<{
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    zoom: number;
    pointerId: number;
    zone: SnapZone;
  } | null>(null);

  const resizeState = useRef<{
    startClientX: number;
    startClientY: number;
    startW: number;
    startH: number;
    zoom: number;
    pointerId: number;
    grip: Grip;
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
        zone: null,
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

      // Arm / disarm the snap zone under the *pointer* (not the window box) so
      // the gesture matches every other tiling OS the player already knows.
      // Zones arm against the full desktop edge (that is where the pointer
      // goes), but resolve against `contentRect`, which clears the TraceHUD
      // strip — otherwise a maximised window's own titlebar controls land
      // underneath the HUD and stop responding.
      const d = desktopRect(s.zoom);
      const place = contentRect(s.zoom);
      const zone = zoneFor(e.clientX / s.zoom, e.clientY / s.zoom, d);
      if (zone !== s.zone) {
        s.zone = zone;
        setSnapPreview(zone ? rectForZone(zone, place) : null);
        if (zone) SoundEngine.uiClick();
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
      // Commit the armed snap, if any.
      if (s.zone) {
        const r = rectForZone(s.zone, contentRect(s.zoom));
        moveWindow(geom.current.id, r.x, r.y);
        resizeWindow(geom.current.id, r.width, r.height);
      }
      setSnapPreview(null);
      dragState.current = null;
    },
    [moveWindow, resizeWindow],
  );

  const makeResizeDown = useCallback(
    (grip: Grip) => (e: React.PointerEvent<HTMLDivElement>) => {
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
        grip,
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
      const w =
        s.grip === 's' ? s.startW : Math.max(MIN_W, s.startW + dx);
      const h =
        s.grip === 'e' ? s.startH : Math.max(MIN_H, s.startH + dy);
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

  /** Double-clicking the title bar toggles maximise / restore. */
  const lastGeom = useRef<Rect | null>(null);
  const onTitleDoubleClick = useCallback(() => {
    const z = getZoom();
    const d = contentRect(z);
    const g = geom.current;
    const isMax =
      Math.abs(g.width - d.width) < 4 && Math.abs(g.height - d.height) < 4;
    SoundEngine.uiClick();
    if (isMax && lastGeom.current) {
      const r = lastGeom.current;
      moveWindow(g.id, r.x, r.y);
      resizeWindow(g.id, r.width, r.height);
      lastGeom.current = null;
    } else {
      lastGeom.current = {
        x: g.x,
        y: g.y,
        width: g.width,
        height: g.height,
      };
      moveWindow(g.id, d.x, d.y);
      resizeWindow(g.id, d.width, d.height);
    }
  }, [moveWindow, resizeWindow]);

  if (windowState.minimized) return null;

  const isActive = activeApp === windowState.id;

  return (
    <>
      {/* Snap-zone preview — rendered by whichever window is being dragged. */}
      {snapPreview && (
        <div
          className="snap-ghost"
          style={{
            left: snapPreview.x,
            top: snapPreview.y,
            width: snapPreview.width,
            height: snapPreview.height,
          }}
        />
      )}

      <div
        onMouseDown={onFocus}
        data-window-id={windowState.id}
        style={{
          position: 'absolute',
          left: windowState.x,
          top: windowState.y,
          width: windowState.width,
          height: windowState.height,
          zIndex: windowState.zIndex,
          // Unfocused windows recede: they desaturate and dim. Deliberately
          // NOT `opacity` — a translucent window lets the windows *underneath*
          // show through it, which reads as a rendering fault rather than as
          // depth. `filter` dims while keeping the panel fully opaque.
          //
          // Tuned to RECEDE, not to switch off: the boot cockpit is three
          // windows meant to be read together, and at the old 0.45/0.68 the
          // NetMap — the instrument every routing decision is made on — opened
          // unfocused and close to illegible. The focus rail and the hard
          // silhouette carry "which one is active"; this only has to rank them.
          filter: isActive ? undefined : 'saturate(0.6) brightness(0.84)',
          transition: 'filter 120ms linear',
        }}
        className={[
          'window-open bg-surface border font-mono text-text flex flex-col select-none',
          isActive ? 'border-border-hot elev-raised' : 'border-border elev-flat',
        ].join(' ')}
      >
        <div
          onPointerDown={onDragPointerDown}
          onPointerMove={onDragPointerMove}
          onPointerUp={onDragPointerUp}
          onPointerCancel={onDragPointerUp}
          onDoubleClick={onTitleDoubleClick}
          title="Drag to move · double-click to maximise · drag to a screen edge to snap"
          className="relative flex items-center justify-between h-7 pl-2 pr-1 cursor-move shrink-0 touch-none"
          style={{
            background: isActive
              ? 'linear-gradient(180deg, #131a22 0%, #0d1117 100%)'
              : '#0b0e13',
            borderBottom: `1px solid ${isActive ? 'rgb(var(--color-border-hot))' : '#1a212b'}`,
          }}
        >
          {/* Focus rail — the loud, unmissable "this one is live" signal. */}
          <span
            aria-hidden
            className="absolute left-0 right-0 top-0 h-[2px] pointer-events-none"
            style={{
              background: isActive
                ? 'linear-gradient(90deg, rgb(var(--color-primary)) 0%, rgb(var(--color-primary)) 34%, rgb(var(--color-primary) / 0.15) 100%)'
                : 'transparent',
            }}
          />

          {/* Title, left-aligned behind a live marker. It used to be centred
              with a redundant 3-letter app tag on the left; the two collided
              on narrow windows and said the same thing twice. */}
          <span className="flex items-center gap-1.5 min-w-0 pointer-events-none">
            <span
              aria-hidden
              className={isActive ? 'text-primary' : 'text-border-hot'}
              style={{ fontSize: 9, lineHeight: 1 }}
            >
              ◆
            </span>
            <span
              className={[
                'font-display text-[11px] font-semibold tracking-[0.2em] uppercase truncate',
                isActive ? 'text-primary glow-text-green' : 'text-muted',
              ].join(' ')}
            >
              {windowState.title}
            </span>
          </span>

          {/* Terminal-native controls. The macOS traffic lights were the only
              piece of borrowed OS grammar left in the shell. */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                SoundEngine.uiClick();
                minimizeWindow(windowState.id);
              }}
              data-window-control="minimize"
              className="w-5 h-5 flex items-center justify-center type-micro text-muted hover:text-warn hover:bg-surface-raised leading-none"
              aria-label="Minimize"
              title="Minimize"
            >
              –
            </button>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                SoundEngine.uiClick();
                onClose();
              }}
              data-window-control="close"
              className="w-5 h-5 flex items-center justify-center type-micro text-muted hover:text-danger hover:bg-danger/15 leading-none"
              aria-label="Close"
              title="Close"
            >
              ×
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-3 text-xs bg-surface">
          {children}
        </div>

        {/* Resize grips — corner plus both edges. The edges are invisible
            4px strips; only the corner is drawn. */}
        <div
          onPointerDown={makeResizeDown('e')}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
          onPointerCancel={onResizePointerUp}
          className="absolute top-7 bottom-4 right-0 w-1 cursor-ew-resize z-10 touch-none"
        />
        <div
          onPointerDown={makeResizeDown('s')}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
          onPointerCancel={onResizePointerUp}
          className="absolute bottom-0 left-0 right-4 h-1 cursor-ns-resize z-10 touch-none"
        />
        <div
          onPointerDown={makeResizeDown('se')}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
          onPointerCancel={onResizePointerUp}
          title="Drag to resize"
          className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-10 touch-none"
          style={{
            background:
              'linear-gradient(135deg, transparent 0%, transparent 52%, ' +
              `${isActive ? 'rgb(var(--color-primary-dim))' : 'rgb(var(--color-border))'} 52%, ${isActive ? 'rgb(var(--color-primary-dim))' : 'rgb(var(--color-border))'} 62%, ` +
              'transparent 62%, transparent 74%, ' +
              `${isActive ? 'rgb(var(--color-primary-dim))' : 'rgb(var(--color-border))'} 74%, ${isActive ? 'rgb(var(--color-primary-dim))' : 'rgb(var(--color-border))'} 84%, ` +
              'transparent 84%)',
          }}
        />
      </div>
    </>
  );
}
