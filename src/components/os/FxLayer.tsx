import { useEffect, type ReactElement } from 'react';
import { useFxStore } from '../../store/fxStore';
import { FxEngine } from '../../engine/FxEngine';
import type { FxCueId } from '../../types/fx';
import { DigitalRain } from './fx/DigitalRain';
import { Wipe } from './fx/Wipe';
import { Locomotive } from './fx/Locomotive';
import { Defrag } from './fx/Defrag';
import { PitchBlack } from './fx/PitchBlack';
import { Handshake } from './fx/Handshake';
import { Thermonuclear } from './fx/Thermonuclear';
import { Wopr } from './fx/Wopr';
import { EmLeak } from './fx/EmLeak';
import {
  Arsenal,
  ClockSpin,
  FogLift,
  GridTilt,
  NoExit,
  OneUp,
  Payday,
  ScanIn,
  SourceWall,
  TraceFreeze,
  Urandom,
} from './fx/ScreenCues';

/**
 * Where screen cues are drawn.
 *
 * Makes no decisions: `FxEngine` has already ruled on whether this cue may
 * play, and `fxStore` holds the single live slot. This component's whole job is
 * to look the id up, mount the right thing, stamp the root attribute the
 * stylesheet keys off, and take it all away again on time.
 *
 * Pointer-transparent by construction (§8a.18) — every cue below is `fixed`
 * and `pointer-events-none`, so a player can keep clicking through one. The
 * only thing this layer ever intercepts is the keypress that ends a cue, and
 * that is a window listener rather than a hit area.
 */

/**
 * Cue id → what draws it.
 *
 * Three ids are deliberately absent: `degauss`, `one_pixel` and `planet` are
 * whole-shell distortions expressed entirely through the root `data-fx`
 * attribute and the stylesheet, so there is nothing for a component to render.
 * `asterisks`, `procmon` and `whois_takeover` are terminal-scoped and belong to the
 * Terminal, which reads the same store.
 */
const SCREEN_CUES: Partial<Record<FxCueId, (p: { durationMs: number }) => ReactElement>> = {
  digital_rain: DigitalRain,
  wipe: Wipe,
  locomotive: Locomotive,
  defrag: Defrag,
  pitch_black: PitchBlack,
  handshake: Handshake,
  thermonuclear: Thermonuclear,
  wopr: Wopr,
  no_exit: NoExit,
  scan_in: ScanIn,
  source_wall: SourceWall,
  one_up: OneUp,
  em_leak: EmLeak,
  grid_tilt: GridTilt,
  urandom: Urandom,
  fog_lift: FogLift,
  arsenal: Arsenal,
  payday: Payday,
  clock_spin: ClockSpin,
  trace_freeze: TraceFreeze,
};

export function FxLayer() {
  const cue = useFxStore((s) => s.cue);
  const nonce = useFxStore((s) => s.nonce);
  const finish = useFxStore((s) => s.finish);
  const interrupt = useFxStore((s) => s.interrupt);

  // The root attribute the stylesheet keys off. Set for EVERY cue, not only the
  // three that need it, so a future effect can reach for a whole-shell rule
  // without touching this component.
  useEffect(() => {
    const root = document.documentElement;
    if (!cue) {
      root.removeAttribute('data-fx');
      return;
    }
    root.setAttribute('data-fx', cue.id);
    return () => root.removeAttribute('data-fx');
  }, [cue, nonce]);

  // Every cue has a hard end. `effectiveDurationMs` is what applies the
  // keyboard-hold ceiling, so a stalled animation degrades to "that was a bit
  // long" rather than "I cannot type any more".
  useEffect(() => {
    if (!cue) return;
    const id = window.setTimeout(() => finish(nonce), FxEngine.effectiveDurationMs(cue));
    return () => clearTimeout(id);
  }, [cue, nonce, finish]);

  // Any keypress or click ends it — except the one cue that holds the keyboard,
  // which `fxStore.interrupt` refuses on its own.
  //
  // Armed on the NEXT frame rather than immediately, and that is load-bearing
  // rather than defensive. Almost every cue is fired from a keypress: the
  // player types `matrix` and presses Enter. React flushes that state update
  // during the same discrete event, so a listener attached synchronously here
  // is in place before the very keydown that caused the cue has finished
  // bubbling to `window` — and instantly cancels it. Measured: the cue lived
  // 3ms.
  //
  // The rule the frame delay encodes is the honest one anyway: **you cannot
  // interrupt an effect you have not been shown yet.** One frame is exactly
  // "after the paint that puts it on screen".
  //
  // Registered in the CAPTURE phase and consumed, so the keypress that
  // dismisses an effect does nothing else. Without that, Escape both ended the
  // cue and opened the pause menu, and a stray keystroke while the rain was
  // falling went into whatever had focus. The rule: **the input that dismisses
  // an effect is spent on the dismissal.**
  useEffect(() => {
    if (!cue) return;
    const end = (e: Event) => {
      // Modifier-only presses are not a dismissal; a player reaching for
      // Ctrl or Shift has not asked for anything yet.
      if (e instanceof KeyboardEvent && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
        return;
      }
      e.stopImmediatePropagation();
      e.preventDefault();
      interrupt();
    };
    let armed = false;
    const raf = requestAnimationFrame(() => {
      armed = true;
      window.addEventListener('keydown', end, { capture: true });
      window.addEventListener('pointerdown', end, { capture: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      if (!armed) return;
      window.removeEventListener('keydown', end, { capture: true });
      window.removeEventListener('pointerdown', end, { capture: true });
    };
  }, [cue, interrupt]);

  if (!cue || cue.scope !== 'screen') return null;
  const Render = SCREEN_CUES[cue.id];
  if (!Render) return null;
  // Keyed on the nonce so re-firing the same cue replays it from the top
  // instead of doing nothing because the element compared equal.
  return <Render key={nonce} durationMs={FxEngine.effectiveDurationMs(cue)} />;
}
