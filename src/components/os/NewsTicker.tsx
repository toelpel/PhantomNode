import { useGameStore } from '../../store/gameStore';

export function NewsTicker() {
  const news = useGameStore((s) => s.news);
  const paused = useGameStore((s) => s.clock.paused);

  // Duplicate for seamless marquee loop.
  const items = [...news, ...news];

  // Keep a constant reading speed regardless of how many headlines are queued:
  // the track scrolls one full set (-50%), so scale the duration by item count.
  // ~7s per headline reads comfortably; clamped so it never crawls or races.
  const duration = Math.min(600, Math.max(60, news.length * 7));

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[9990] overflow-hidden phosphor flex items-stretch"
      style={{
        height: 22,
        background:
          'linear-gradient(180deg, #0c0f14 0%, #0a0c0f 60%, rgb(var(--color-background)) 100%)',
        borderBottom: '1px solid rgb(var(--color-border))',
      }}
    >
      {/* Feed tag — anchors the strip so the marquee reads as a wire service
          rather than as text sliding off the edge of the screen. */}
      <div
        className="flex-shrink-0 flex items-center px-2 type-micro tracking-[0.24em] text-background bg-primary-dim select-none"
        aria-hidden
      >
        WIRE
      </div>

      {/* The marquee is masked at both ends: without this, headlines are
          guillotined mid-letter against the viewport edges. */}
      <div className="relative flex-1 overflow-hidden edge-mask-x">
        <div
          className="ticker-track h-full items-center text-[11px] tracking-wider font-mono leading-[22px]"
          style={{
            animationDuration: `${duration}s`,
            // Only force 'paused' when the game clock is paused; leave it unset
            // otherwise so the CSS :hover pause still works.
            ...(paused ? { animationPlayState: 'paused' as const } : {}),
          }}
        >
          {items.map((item, i) => (
            <span
              key={`${item.id}-${i}`}
              className={
                item.playerCaused
                  ? 'text-primary px-3 glow-text-green'
                  : 'text-muted px-3'
              }
            >
              {/* Player-caused headlines get a marker, not just a colour —
                  colour alone fails for colour-blind players. */}
              {item.playerCaused && (
                <span className="text-primary-dim mr-1.5">▶</span>
              )}
              {item.headline}
              <span className="text-border-hot mx-3">◆</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
