import type { ReactNode } from 'react';
import { useGameStore } from '../../store/gameStore';
import { SoundEngine } from '../../engine/SoundEngine';
import type { AppType } from '../../types/game';

/**
 * The designed empty state.
 *
 * Half the apps open on nothing in the first hour — an empty Vault, an empty
 * trophy case, no logs, no leads — and they all said so with one grey sentence
 * floating at the top of a 500px void. That is the screen a new player sees
 * most often, so it is worth drawing.
 *
 * Three parts, in the shell's own grammar: a hairline schematic (never an image
 * asset), a line of in-fiction voice, and — the part that actually helps — a
 * button that takes you to wherever the emptiness gets solved.
 */

export type EmptyGlyph =
  | 'vault'
  | 'trophy'
  | 'logs'
  | 'leads'
  | 'inbox'
  | 'notices'
  | 'terminal';

/**
 * Hairline schematics on a 64×64 grid. Same 45°/orthogonal grammar and square
 * caps as the icon set, drawn much larger and much fainter — a watermark, not
 * an illustration.
 */
const GLYPHS: Record<EmptyGlyph, ReactNode> = {
  // An open, empty strongbox.
  vault: (
    <>
      <path d="M8 20 H56 V56 H8 Z" />
      <path d="M8 20 L18 8 H46 L56 20" />
      <path d="M24 36 H40 M32 30 V44" strokeOpacity="0.5" />
      <path d="M8 56 L56 20" strokeOpacity="0.25" strokeDasharray="2 4" />
    </>
  ),
  // An empty plinth with nothing on it.
  trophy: (
    <>
      <path d="M20 48 H44 V56 H20 Z" />
      <path d="M14 56 H50" />
      <path d="M26 48 V40 M38 48 V40" strokeDasharray="2 3" strokeOpacity="0.5" />
      <path d="M22 32 H42" strokeDasharray="2 3" strokeOpacity="0.3" />
    </>
  ),
  // A clean ledger — ruled lines, nothing written.
  logs: (
    <>
      <path d="M12 10 H52 V54 H12 Z" />
      <path d="M20 22 H44 M20 30 H44 M20 38 H36" strokeOpacity="0.35" />
      <path d="M12 10 L52 54" strokeOpacity="0.2" strokeDasharray="2 4" />
    </>
  ),
  // A severed thread — nothing to follow.
  leads: (
    <>
      <path d="M10 32 H26" />
      <path d="M38 32 H54" />
      <path d="M26 26 L32 32 L26 38" strokeOpacity="0.5" />
      <path d="M38 26 L32 32 L38 38" strokeOpacity="0.5" />
      <path d="M12 14 H20 M44 50 H52" strokeOpacity="0.25" />
    </>
  ),
  // An empty envelope.
  inbox: (
    <>
      <path d="M8 16 H56 V50 H8 Z" />
      <path d="M8 16 L32 36 L56 16" strokeOpacity="0.45" />
      <path d="M8 50 L26 32 M56 50 L38 32" strokeOpacity="0.25" />
    </>
  ),
  // A quiet bell — nothing ringing.
  notices: (
    <>
      <path d="M18 42 V26 L32 12 L46 26 V42 Z" />
      <path d="M10 50 H54" />
      <path d="M26 50 H38" strokeOpacity="0.6" />
      <path d="M14 14 L50 50" strokeOpacity="0.2" strokeDasharray="2 4" />
    </>
  ),
  // A prompt with a cursor and nothing typed after it.
  terminal: (
    <>
      <path d="M8 12 H56 V52 H8 Z" />
      <path d="M8 20 H56" strokeOpacity="0.45" />
      <path d="M16 30 L23 36 L16 42" strokeOpacity="0.6" />
      <path d="M28 42 H34" strokeOpacity="0.6" />
      <path d="M40 30 H48 M40 30 V42 M40 42 H48" strokeOpacity="0.18" strokeDasharray="2 3" />
    </>
  ),
};

interface EmptyStateProps {
  glyph: EmptyGlyph;
  /** Short, in the machine's voice. Rendered in the display face. */
  title: string;
  /** One sentence. What this place is for, or why it is empty. */
  body: string;
  /** Optional: the app that resolves the emptiness. */
  action?: { label: string; app: AppType };
  /** Optional extra line under the action — a hint, a cost, a warning. */
  footnote?: ReactNode;
}

export function EmptyState({
  glyph,
  title,
  body,
  action,
  footnote,
}: EmptyStateProps) {
  const openOrFocusApp = useGameStore((s) => s.openOrFocusApp);

  return (
    <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center px-6 select-none">
      <svg
        width="96"
        height="96"
        viewBox="0 0 64 64"
        fill="none"
        stroke="rgb(var(--color-primary))"
        strokeWidth="1"
        strokeLinecap="square"
        strokeLinejoin="miter"
        aria-hidden
        style={{ opacity: 0.18 }}
        className="phosphor"
      >
        {GLYPHS[glyph]}
      </svg>

      <div className="font-display text-[13px] font-semibold tracking-[0.24em] uppercase text-muted mt-4">
        {title}
      </div>
      {/* `text-muted`, not `border-hot`: that token is a border colour and sits at
          ≈1.8:1 on the surface — the sentence that explains the screen was the
          least readable thing on it. */}
      <p className="type-micro text-muted leading-relaxed mt-1.5 max-w-[42ch]">
        {body}
      </p>

      {action && (
        <button
          type="button"
          onClick={() => {
            SoundEngine.uiClick();
            openOrFocusApp(action.app);
          }}
          className="mt-4 h-[24px] px-3 border border-primary-dim text-primary type-micro tracking-[0.18em] whitespace-nowrap hover:bg-primary hover:text-background transition-colors"
        >
          {action.label} →
        </button>
      )}

      {footnote && (
        <div className="type-micro text-muted/80 mt-3 max-w-[44ch] leading-relaxed">
          {footnote}
        </div>
      )}
    </div>
  );
}
