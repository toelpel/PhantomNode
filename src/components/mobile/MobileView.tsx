import type { ReactNode } from 'react';

/**
 * Shared full-screen mobile view frame: a fixed title strip + a scrollable
 * body. Every tab view renders inside one of these so density, spacing, and
 * scroll behaviour stay consistent across the shell.
 */
export function MobileView({
  title,
  right,
  children,
  padded = true,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
  padded?: boolean;
}) {
  return (
    <div className="h-full flex flex-col font-mono">
      <div className="flex-none flex items-center justify-between px-3 h-9 border-b border-border bg-surface/60">
        <span className="text-primary tracking-[0.25em] type-micro font-bold">
          {title}
        </span>
        {right}
      </div>
      <div
        className={[
          'flex-1 overflow-y-auto overscroll-contain',
          padded ? 'p-3' : '',
        ].join(' ')}
      >
        {children}
      </div>
    </div>
  );
}

/** Themed "module not built yet" body — used by the scaffold views until their
 *  slice lands. */
export function MobilePlaceholder({ note }: { note: string }) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-muted">
      <div className="type-micro tracking-[0.3em] text-primary-dim">
        ▚ MODULE INITIALISING
      </div>
      <div className="type-micro text-muted max-w-[240px] leading-relaxed">
        {note}
      </div>
    </div>
  );
}
