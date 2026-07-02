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
      className="fixed top-0 left-0 right-0 z-[9990] overflow-hidden phosphor"
      style={{
        height: 22,
        background: '#0a0c0f',
        borderBottom: '1px solid #1e2430',
      }}
    >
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
            {item.headline}
            <span className="text-border mx-3">◆</span>
          </span>
        ))}
      </div>
    </div>
  );
}
