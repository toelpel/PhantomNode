import { useGameStore } from '../../store/gameStore';

export function NewsTicker() {
  const news = useGameStore((s) => s.news);

  // Duplicate for seamless marquee loop.
  const items = [...news, ...news];

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[9990] overflow-hidden phosphor"
      style={{
        height: 22,
        background: '#0a0c0f',
        borderBottom: '1px solid #1e2430',
      }}
    >
      <div className="ticker-track h-full items-center text-[11px] tracking-wider font-mono leading-[22px]">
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
