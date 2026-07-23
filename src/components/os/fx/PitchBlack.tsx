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

  useEffect(() => {
    // One blink, once, somewhere in the middle. Twice would be a monster; once
    // is a doubt.
    const at = window.setTimeout(() => setEyes(true), durationMs * 0.46);
    const off = window.setTimeout(() => setEyes(false), durationMs * 0.62);

    // Typing into the dark is answered by the shell, not by this layer — but
    // the warning has to come from somewhere the player is looking, and in a
    // black room that is the toast rail.
    const warn = window.setTimeout(() => {
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'It is pitch black.',
        body: 'You are likely to be eaten by a grue.',
        ttl: 3200,
      });
    }, 400);
    return () => {
      clearTimeout(at);
      clearTimeout(off);
      clearTimeout(warn);
    };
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
          className="absolute left-1/2 -translate-x-1/2 flex gap-6"
          style={{ top: '46vh', animation: 'fx-grue-blink 1.4s steps(1, end) 1' }}
        >
          <span className="block w-3 h-1.5 bg-danger" />
          <span className="block w-3 h-1.5 bg-danger" />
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
