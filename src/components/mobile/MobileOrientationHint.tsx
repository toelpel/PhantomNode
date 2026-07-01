import { useEffect, useState } from 'react';

/**
 * Portrait is the designed target for the Mobile Shell. On a short landscape
 * phone (where the hack overlays would be cramped for vertical room) we show a
 * gentle full-screen "rotate to portrait" prompt instead of a squeezed layout —
 * so the player is never stuck in a broken orientation. Roomy landscape (tablet
 * height) is left alone.
 */
export function MobileOrientationHint() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const check = () => {
      const landscape = window.innerWidth > window.innerHeight;
      const short = window.innerHeight < 480;
      setShow(landscape && short);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!show) return null;

  return (
    <div className="fixed inset-0 z-[26000] bg-background flex flex-col items-center justify-center gap-4 font-mono px-8 text-center">
      <div className="text-primary text-5xl" style={{ animation: 'phosphor 3s ease-in-out infinite' }}>
        ↻
      </div>
      <div className="text-primary type-heading tracking-[0.25em]">
        ROTATE TO PORTRAIT
      </div>
      <div className="text-muted type-body max-w-[280px] leading-relaxed">
        PHANTOM//NODE plays best upright — the trace, the route and the breach
        all want vertical room. Turn your device.
      </div>
    </div>
  );
}
