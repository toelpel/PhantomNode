import { useEffect, useState } from 'react';
import { useUIStore } from '../../../store/uiStore';

/**
 * `plugh` — it is pitch black.
 *
 * The grue was invented as an excuse: the authors needed a reason you could not
 * wander the unlit parts of the map, and a monster nobody has ever seen was
 * cheaper than lighting the rooms. It became the most famous creature in
 * interactive fiction by never once appearing on screen, which is a standard
 * this cue tries to hold — you get two eyes for four frames and nothing else.
 *
 * The Terminal's own glow survives, because a dark room you cannot type into is
 * a lockout, and this egg is not one of those.
 */
export function PitchBlack({ durationMs }: { durationMs: number }) {
  const [eyes, setEyes] = useState(false);
  // Where the grue is looking from. It moves between blinks — it is circling.
  const [pos, setPos] = useState({ x: 50, y: 46 });

  useEffect(() => {
    // Several blinks from moving positions, spread across the dark. One blink
    // read as a glitch; a thing that keeps opening its eyes somewhere new is a
    // thing that is out there with you. Still never a whole monster — two eyes
    // for a moment, gone, then two eyes elsewhere.
    const spots = [
      { x: 34, y: 40 },
      { x: 68, y: 52 },
      { x: 52, y: 38 },
      { x: 24, y: 58 },
      { x: 74, y: 42 },
    ];
    const timers: number[] = [];
    spots.forEach((spot, i) => {
      // Fit the blinks between the fade-in (16%) and fade-out (84%).
      const on = durationMs * (0.22 + i * 0.13);
      timers.push(window.setTimeout(() => { setPos(spot); setEyes(true); }, on));
      timers.push(window.setTimeout(() => setEyes(false), on + durationMs * 0.07));
    });

    // Typing into the dark is answered by the shell, not by this layer — but
    // the warning has to come from somewhere the player is looking, and in a
    // black room that is the toast rail.
    timers.push(window.setTimeout(() => {
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'It is pitch black.',
        body: 'You are likely to be eaten by a grue.',
        ttl: 3200,
      });
    }, 400));
    return () => timers.forEach(clearTimeout);
  }, [durationMs]);

  return (
    <div
      className="fixed inset-0 z-[26500] pointer-events-none"
      aria-hidden
      style={{
        // Not flat black: a terminal in a dark room still throws a little light
        // on the wall behind it, and the falloff is what makes it read as a
        // room rather than as the renderer having failed.
        background:
          'radial-gradient(120% 90% at 50% 62%, rgba(0,0,0,0.90) 0%, rgba(0,0,0,0.985) 46%, #000 100%)',
        animation: `fx-dark-fall ${durationMs}ms ease-in-out forwards`,
      }}
    >
      {eyes && (
        <div
          className="absolute flex gap-5"
          style={{
            left: `${pos.x}vw`,
            top: `${pos.y}vh`,
            transform: 'translate(-50%, -50%)',
            animation: 'fx-grue-blink 0.9s steps(1, end) 1',
          }}
        >
          <span className="block w-3 h-1.5 bg-danger" style={{ boxShadow: '0 0 6px 1px rgb(var(--color-danger) / 0.7)' }} />
          <span className="block w-3 h-1.5 bg-danger" style={{ boxShadow: '0 0 6px 1px rgb(var(--color-danger) / 0.7)' }} />
        </div>
      )}
      <div
        className="absolute left-1/2 -translate-x-1/2 type-micro tracking-[0.4em] text-muted/40"
        style={{ bottom: '18vh' }}
      >
        &gt; _
      </div>
    </div>
  );
}
