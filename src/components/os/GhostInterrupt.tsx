import { useEffect, useMemo, useRef, useState } from 'react';
import { useNemesisStore } from '../../store/nemesisStore';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { useFxStore } from '../../store/fxStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { reducedMotion } from '../../store/settings';
import {
  generateSigil,
  destabilizeSigil,
  type Sigil as SigilData,
} from '../../engine/Sigil';
import { Sigil } from '../ui/Sigil';

/**
 * GHOST_7 has no drawn avatar — it *is* a destabilized server sigil. We seed a
 * stable 'ghost-7' sigil, then a requestAnimationFrame loop feeds a rising
 * `time` into the pure `destabilizeSigil` helper so the form jitters. Two
 * offset copies tinted accent (cyan) and danger (red) give a chromatic channel
 * split. Both jitter amplitude and the split widen with nemesis hostility.
 */
function GhostForm({ hostility, size = 150 }: { hostility: number; size?: number }) {
  const base = useMemo<SigilData>(
    () =>
      generateSigil({
        id: 'ghost-7',
        type: 'darknet',
        securityLevel: 5,
        owner: 'GHOST_7',
      }),
    [],
  );

  const [frame, setFrame] = useState(0);
  const rafRef = useRef<number | null>(null);
  const reduceMotion = reducedMotion();

  useEffect(() => {
    // Reduced-motion → skip the jitter RAF loop entirely; the form renders as a
    // single static destabilized frame (still on-brand, but no per-frame churn).
    if (reduceMotion) return;
    let running = true;
    const loop = (t: number) => {
      if (!running) return;
      // Quantize to ~30fps of distinct jitter frames — the helper floors time.
      setFrame(Math.floor(t / 33));
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      running = false;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [reduceMotion]);

  // Deterministic destabilized geometry for this frame + hostility.
  const jittered = useMemo(
    () => destabilizeSigil(base, frame, hostility),
    [base, frame, hostility],
  );

  // Chromatic split widens with hostility: ~1px at 60 → ~5px near 100.
  const split = 0.5 + (Math.min(100, hostility) / 100) * 5;

  const tint = (sigil: SigilData, color: string): SigilData => ({
    ...sigil,
    colors: { stroke: color, fill: 'transparent', edge: color },
    overlay: null,
  });

  return (
    <div
      className="relative"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {/* Cyan channel, offset one way. */}
      <div
        className="absolute inset-0"
        style={{ transform: `translate(${-split}px, ${split * 0.4}px)`, mixBlendMode: 'screen', opacity: 0.8 }}
      >
        <Sigil sigil={tint(jittered, 'var(--accent, rgb(var(--color-accent)))')} size={size} />
      </div>
      {/* Red channel, offset the other way. */}
      <div
        className="absolute inset-0"
        style={{ transform: `translate(${split}px, ${-split * 0.4}px)`, mixBlendMode: 'screen', opacity: 0.8 }}
      >
        <Sigil sigil={tint(jittered, 'rgb(var(--color-danger))')} size={size} />
      </div>
      {/* Core form on top. */}
      <div className="absolute inset-0">
        <Sigil sigil={jittered} size={size} />
      </div>
    </div>
  );
}

/**
 * GHOST_7 takes over the desktop briefly. When hostility ≥ 60 and the
 * player is *not* mid-hack, a 900-tick-cooldown intrusion fires a 3-second
 * full-screen overlay with a binary choice. The choice nudges the player's
 * pattern + drops a story breadcrumb.
 *
 * Implemented as a separate overlay (not inside HackSession) so it can
 * appear on the Desktop and override every other window briefly.
 */
const COOLDOWN_TICKS = 900;

type Variant = 'route' | 'wallet' | 'mail';

function pickVariant(): Variant {
  const r = Math.random();
  if (r < 0.34) return 'route';
  if (r < 0.67) return 'wallet';
  return 'mail';
}

export function GhostInterrupt() {
  const hostility = useNemesisStore((s) => s.hostility);
  const tick = useGameStore((s) => s.clock.tick);
  const [active, setActive] = useState<{
    variant: Variant;
    spawnedAt: number;
  } | null>(null);
  // Cooldown bookkeeping, never rendered — a ref, so stamping it does not
  // schedule a re-render (and re-run this effect) for something invisible.
  const lastFiredTick = useRef(0);

  // Schedule intrusions when hostility ≥ 60, cooldown respected.
  useEffect(() => {
    if (hostility < 60) return;
    if (active) return;
    if (tick - lastFiredTick.current < COOLDOWN_TICKS) return;
    // 4% chance per check (and we check once per render cycle which is
    // throttled by Zustand store updates, so this fires sparingly).
    if (Math.random() > 0.04) return;

    // A ward is engraved on the floor — the shell's `elbereth` egg. She turns
    // around, once. The cooldown is still spent, so this costs her a visit and
    // not a beat: nothing on her story ladder is skipped or reordered, because
    // the ladder keys off `observedHacks` and this touches none of it.
    if (useNemesisStore.getState().consumeWard()) {
      lastFiredTick.current = tick;
      useUIStore.getState().pushToast({
        kind: 'event',
        title: 'ELBERETH',
        body: 'something came to the door and read the floor. it did not come in.',
        ttl: 6000,
      });
      return;
    }

    // An intrusion is a system event: it cancels any running shell cue and
    // takes the keyboard back — including the `whois_takeover` takeover, whose
    // player-interrupt exception never covers a threat to the run. cancel()
    // ignores every cue flag by design.
    useFxStore.getState().cancel();
    // Deliberate: this effect IS the event source — an intrusion is rolled
    // against the clock, behind a hostility gate, a cooldown and a 4% chance.
    // Every one of those early-returns above, so this line is reached rarely
    // and cannot cascade; and a random roll is not something render may do.
    // oxlint-disable-next-line react/set-state-in-effect
    setActive({ variant: pickVariant(), spawnedAt: tick });
    lastFiredTick.current = tick;
    SoundEngine.traceWarning();
  }, [hostility, tick, active]);

  if (!active) return null;

  const dismiss = (chose: 'left' | 'right') => {
    SoundEngine.uiClick();
    handleChoice(active.variant, chose);
    setActive(null);
  };

  return (
    <div
      className="fixed inset-0 z-[22000] bg-background/80 backdrop-blur-sm flex items-center justify-center font-mono"
      style={{ animation: 'fade-in 0.4s ease forwards' }}
    >
      <div className="absolute inset-0 pointer-events-none scanline" />
      <div className="relative border border-danger bg-surface p-6 w-[560px] max-w-[92vw] elev-raised">
        <div className="flex justify-center mb-3">
          <GhostForm hostility={hostility} size={140} />
        </div>
        <div className="text-danger text-[10px] tracking-[0.4em] mb-2 glitch text-center">
          ⛬ GHOST_7 IS ON YOUR MACHINE
        </div>
        <div className="text-primary text-base tracking-widest mb-3">
          {PROMPTS[active.variant].title}
        </div>
        <div className="text-muted text-[11px] leading-relaxed mb-5">
          {PROMPTS[active.variant].body}
        </div>
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => dismiss('left')}
            className="flex-1 px-3 py-2 border border-primary text-primary tracking-widest text-[11px] hover:bg-primary hover:text-background"
          >
            {PROMPTS[active.variant].left}
          </button>
          <button
            type="button"
            onClick={() => dismiss('right')}
            className="flex-1 px-3 py-2 border border-danger text-danger tracking-widest text-[11px] hover:bg-danger hover:text-background"
          >
            {PROMPTS[active.variant].right}
          </button>
        </div>
        <div className="text-center text-[9px] text-muted mt-4 italic">
          this is not your inbox
        </div>
      </div>
    </div>
  );
}

const PROMPTS: Record<
  Variant,
  { title: string; body: string; left: string; right: string }
> = {
  route: {
    title: 're: your bounce route',
    body: 'i swapped one of your favourite hops for a honeypot. dare you to walk into it. accept and i lower your active trace by 20% next session. refuse and i keep the swap, you find it the hard way.',
    left: '[ ACCEPT — -20% trace next hack ]',
    right: '[ REFUSE — i ignore her ]',
  },
  wallet: {
    title: 're: your wallet',
    body: 'i could route ¢600 from a dead account to your gateway right now. say yes and you owe me one favour. say no and i siphon ¢200 to teach you i could.',
    left: '[ TAKE THE ¢600 — owe a favour ]',
    right: '[ REFUSE — lose ¢200 ]',
  },
  mail: {
    title: 're: a name',
    body: 'i found a name in the previous gateway-owner\'s deleted drafts. the FSB has the body. you want the name? you owe me one routing diagram from your next job.',
    left: '[ TRADE — i name them ]',
    right: '[ KEEP MY ROUTES — she leaves ]',
  },
};

function handleChoice(variant: Variant, side: 'left' | 'right') {
  const game = useGameStore.getState();
  const ui = useUIStore.getState();
  const nemesis = useNemesisStore.getState();
  if (variant === 'route') {
    if (side === 'left') {
      // -20% trace speed on the next startHack. Consumed in networkStore.
      nemesis.setPendingTraceMult(0.8);
      ui.pushToast({
        kind: 'event',
        title: 'GHOST_7 will lower next-trace',
        body: 'one-shot −20% trace banked for next hack',
        ttl: 4000,
      });
      game.addMail({
        from: 'GHOST_7',
        subject: 'deal',
        body: 'i\'ll lift the trace pressure on your next hack. one time.',
        read: false,
        faction: 'neutral',
      });
    } else {
      nemesis.observeHack([]); // bump hostility a tiny bit
    }
  } else if (variant === 'wallet') {
    if (side === 'left') {
      game.addCredits(600);
    } else {
      game.addCredits(-200);
    }
  } else {
    if (side === 'left') {
      game.addMail({
        from: 'GHOST_7',
        subject: 'the name',
        body: 'their handle was MNEMOSYNE. they were good. the FSB caught them at gov-fsb. the body is on ice in a black-site server you\'ll meet again. — G_7',
        read: false,
        faction: 'neutral',
      });
    }
  }
}
