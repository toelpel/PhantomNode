import type { ReactNode } from 'react';

/**
 * The masthead every app window wears.
 *
 * Each app had grown its own header — different type face, different size,
 * different rules about where the counters and the buttons sat — so opening
 * three windows produced three visual dialects. One primitive fixes the
 * grammar: display face for the app name, mono micro for the live counters,
 * controls flush right, one hairline rule underneath.
 */
interface AppHeaderProps {
  /** The app name. Rendered uppercase in the display face. */
  title: string;
  /** Live counters / status line beside the title. Mono, muted. */
  meta?: ReactNode;
  /** Controls, flush right. */
  children?: ReactNode;
}

export function AppHeader({ title, meta, children }: AppHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border pb-2 mb-2 flex-shrink-0">
      <div className="flex items-baseline gap-3 min-w-0">
        <span className="font-display text-primary text-[13px] font-semibold tracking-[0.2em] uppercase whitespace-nowrap">
          {title}
        </span>
        {meta && (
          <span className="type-micro text-muted truncate tabular-nums">
            {meta}
          </span>
        )}
      </div>
      {children && (
        <div className="flex items-center gap-1 flex-shrink-0">{children}</div>
      )}
    </div>
  );
}

/**
 * A right-aligned status pill for header meta that needs emphasis (scanner
 * level, tier, balance). Same 20px control height as the header buttons so the
 * row keeps a single baseline.
 */
export function HeaderPill({
  children,
  tone = 'accent',
  title,
}: {
  children: ReactNode;
  tone?: 'accent' | 'primary' | 'danger' | 'muted';
  title?: string;
}) {
  const tones = {
    accent: 'text-accent border-accent/40 bg-accent/10',
    primary: 'text-primary border-primary/40 bg-primary/10',
    danger: 'text-danger border-danger/40 bg-danger/10',
    muted: 'text-muted border-border',
  } as const;
  return (
    <span
      title={title}
      className={`type-micro tracking-widest border px-2 py-0.5 whitespace-nowrap ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
