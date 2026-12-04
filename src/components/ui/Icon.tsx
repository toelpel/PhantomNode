/**
 * GHOST TERMINAL icon set.
 *
 * One orthogonal / 45° grammar drawn on a 24x24 grid: square line-caps
 * (sharp corners are the brand), 2px strokes, `currentColor` so every icon
 * inherits the active/idle text colour of its host. Curves appear ONLY where
 * a curve carries meaning (the RAM chip pins, the wallet clasp). Unknown
 * names render nothing — callers can pass a name that may not exist yet
 * without crashing.
 */
import type { ReactElement } from 'react';

export type IconName =
  | 'mission'
  | 'mail'
  | 'netmap'
  | 'connection'
  | 'store'
  | 'hardware'
  | 'log'
  | 'wallet'
  | 'ledger'
  | 'irc'
  | 'terminal'
  | 'trace'
  | 'cpu'
  | 'ram'
  | 'proxy'
  | 'crack'
  | 'disconnect'
  | 'trophy'
  | 'bell'
  | 'dossier'
  | 'music';

interface IconProps {
  name: string;
  size?: number;
  className?: string;
}

// Each entry is the inner geometry of a 24x24 viewBox. Kept as raw JSX so the
// tree-shaker drops nothing and there is zero runtime path parsing.
const PATHS: Record<IconName, ReactElement> = {
  // Contract / target — a document with a locked-on reticle corner.
  mission: (
    <>
      <path d="M5 3 H15 L19 7 V21 H5 Z" />
      <polyline points="15,3 15,7 19,7" />
      <path d="M9 12 H15 M9 16 H13" />
    </>
  ),
  // Mail — envelope with a hard diagonal flap.
  mail: (
    <>
      <path d="M3 5 H21 V19 H3 Z" />
      <polyline points="3,5 12,13 21,5" />
    </>
  ),
  // NetMap — three nodes wired on a diagonal spine.
  netmap: (
    <>
      <path d="M4 4 H8 V8 H4 Z" />
      <path d="M16 16 H20 V20 H16 Z" />
      <path d="M16 4 H20 V8 H16 Z" />
      <polyline points="8,6 12,6 12,18 16,18" />
      <line x1="12" y1="6" x2="16" y2="6" />
    </>
  ),
  // Connection — plug crossing a boundary.
  connection: (
    <>
      <line x1="3" y1="12" x2="10" y2="12" />
      <line x1="14" y1="12" x2="21" y2="12" />
      <path d="M10 8 H14 V16 H10 Z" />
      <line x1="17" y1="9" x2="17" y2="15" />
    </>
  ),
  // Darknet store — a market stall / boxed grid.
  store: (
    <>
      <path d="M3 8 H21 V20 H3 Z" />
      <polyline points="3,8 5,4 19,4 21,8" />
      <line x1="12" y1="8" x2="12" y2="20" />
      <line x1="3" y1="14" x2="21" y2="14" />
    </>
  ),
  // Hardware / gateway — a chip with edge pins.
  hardware: (
    <>
      <path d="M7 7 H17 V17 H7 Z" />
      <line x1="10" y1="3" x2="10" y2="7" />
      <line x1="14" y1="3" x2="14" y2="7" />
      <line x1="10" y1="17" x2="10" y2="21" />
      <line x1="14" y1="17" x2="14" y2="21" />
      <line x1="3" y1="10" x2="7" y2="10" />
      <line x1="3" y1="14" x2="7" y2="14" />
      <line x1="17" y1="10" x2="21" y2="10" />
      <line x1="17" y1="14" x2="21" y2="14" />
    </>
  ),
  // Log — stacked records with a strike line.
  log: (
    <>
      <path d="M4 4 H20 V20 H4 Z" />
      <line x1="7" y1="8" x2="17" y2="8" />
      <line x1="7" y1="12" x2="17" y2="12" />
      <line x1="7" y1="16" x2="13" y2="16" />
    </>
  ),
  // Wallet — pouch with a hard clasp (the one sanctioned curve).
  wallet: (
    <>
      <path d="M3 6 H19 V20 H3 Z" />
      <path d="M19 10 H21 V16 H19" />
      <circle cx="15" cy="13" r="1" />
    </>
  ),
  // Ledger — a bound book seen flat: spine on the left, ruled entries, and a
  // struck total rule at the foot. Deliberately not a second wallet: the vault
  // holds things you took, this holds what you owe.
  ledger: (
    <>
      <path d="M4 3 H20 V21 H4 Z" />
      <path d="M7 3 V21" />
      <path d="M10 8 H17" />
      <path d="M10 12 H17" />
      <path d="M10 16 H17" />
      <path d="M9 18.5 H18" />
    </>
  ),
  // IRC — chat bubble with a hard tail.
  irc: (
    <>
      <path d="M4 4 H20 V15 H10 L5 20 V15 H4 Z" />
      <line x1="8" y1="9" x2="16" y2="9" />
      <line x1="8" y1="12" x2="13" y2="12" />
    </>
  ),
  // Terminal — prompt caret + underscore cursor.
  terminal: (
    <>
      <path d="M3 4 H21 V20 H3 Z" />
      <polyline points="7,9 10,12 7,15" />
      <line x1="12" y1="15" x2="17" y2="15" />
    </>
  ),
  // Trace — rising signal / market climb.
  trace: (
    <>
      <polyline points="3,20 9,14 13,17 21,6" />
      <polyline points="21,11 21,6 16,6" />
    </>
  ),
  // CPU — square die with a core.
  cpu: (
    <>
      <path d="M7 7 H17 V17 H7 Z" />
      <path d="M10 10 H14 V14 H10 Z" />
      <line x1="9" y1="4" x2="9" y2="7" />
      <line x1="15" y1="4" x2="15" y2="7" />
      <line x1="9" y1="17" x2="9" y2="20" />
      <line x1="15" y1="17" x2="15" y2="20" />
      <line x1="4" y1="9" x2="7" y2="9" />
      <line x1="4" y1="15" x2="7" y2="15" />
      <line x1="17" y1="9" x2="20" y2="9" />
      <line x1="17" y1="15" x2="20" y2="15" />
    </>
  ),
  // RAM — module with contact pins along the base.
  ram: (
    <>
      <path d="M3 6 H21 V16 H3 Z" />
      <line x1="7" y1="6" x2="7" y2="16" />
      <line x1="12" y1="6" x2="12" y2="16" />
      <line x1="17" y1="6" x2="17" y2="16" />
      <line x1="5" y1="16" x2="5" y2="20" />
      <line x1="9" y1="16" x2="9" y2="20" />
      <line x1="15" y1="16" x2="15" y2="20" />
      <line x1="19" y1="16" x2="19" y2="20" />
    </>
  ),
  // Proxy — layered shields / relay hops.
  proxy: (
    <>
      <path d="M6 4 H18 L18 10 L12 14 L6 10 Z" />
      <polyline points="8,13 12,16 16,13" />
      <polyline points="8,17 12,20 16,17" />
    </>
  ),
  // Crack — a key breaking a locked hasp.
  crack: (
    <>
      <path d="M6 11 H18 V20 H6 Z" />
      <polyline points="9,11 9,7 12,4 15,7 15,11" />
      <polyline points="12,14 11,16 13,16 12,18" />
    </>
  ),
  // Disconnect — plug pulled, break in the line.
  disconnect: (
    <>
      <line x1="3" y1="12" x2="9" y2="12" />
      <line x1="15" y1="12" x2="21" y2="12" />
      <polyline points="9,8 11,12 9,16" />
      <polyline points="15,8 13,12 15,16" />
    </>
  ),
  // Trophy — squared cup on a plinth with side handles.
  trophy: (
    <>
      <path d="M8 4 H16 V9 L13 12 H11 L8 9 Z" />
      <polyline points="8,5 6,5 6,8 9,9" />
      <polyline points="16,5 18,5 18,8 15,9" />
      <line x1="12" y1="12" x2="12" y2="16" />
      <path d="M9 16 H15 V19 H9 Z" />
      <line x1="7" y1="20" x2="17" y2="20" />
    </>
  ),
  // Bell — an angular alert bell with a clapper. The notice log lives here.
  bell: (
    <>
      <path d="M6 17 V11 L12 5 L18 11 V17 Z" />
      <line x1="4" y1="20" x2="20" y2="20" />
      <line x1="10" y1="20" x2="14" y2="20" strokeWidth={3} />
    </>
  ),
  // Intel — an ID card: a head-and-shoulders mark beside ruled lines. Intel and
  // the Investigation board shared `connection`, so two different apps sat in
  // the taskbar under one glyph and only the tooltip told them apart.
  dossier: (
    <>
      <path d="M3 5 H21 V19 H3 Z" />
      <path d="M6.5 15.5 V14 L8.5 12 L10.5 14 V15.5" />
      <path d="M7.5 9 H9.5 V11 H7.5 Z" />
      <line x1="13" y1="9.5" x2="18" y2="9.5" />
      <line x1="13" y1="12.5" x2="18" y2="12.5" />
      <line x1="13" y1="15.5" x2="16" y2="15.5" />
    </>
  ),
  // Tracker — a waveform in a slot, not a music note. This is a demoscene
  // tape deck, and a treble clef would be the wrong subculture entirely.
  music: (
    <>
      <path d="M3 4 H21 V20 H3 Z" />
      <line x1="6" y1="12" x2="6" y2="14" />
      <line x1="8.5" y1="9" x2="8.5" y2="17" />
      <line x1="11" y1="7" x2="11" y2="19" />
      <line x1="13.5" y1="10" x2="13.5" y2="16" />
      <line x1="16" y1="8" x2="16" y2="18" />
      <line x1="18.5" y1="11" x2="18.5" y2="15" />
    </>
  ),
};

export function Icon({ name, size = 16, className }: IconProps): ReactElement | null {
  const geometry = PATHS[name as IconName];
  if (!geometry) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {geometry}
    </svg>
  );
}
