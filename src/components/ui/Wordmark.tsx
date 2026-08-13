import { reducedMotion } from '../../store/settings';

interface WordmarkProps {
  /** Rendered pixel height of the mark. Width scales with the viewBox ratio. */
  height?: number;
  className?: string;
  /** Play the one-time glitch-slice on mount. Off = clean static mark. */
  animate?: boolean;
}

const VB_W = 660;
const VB_H = 104;

// Custom-kerned "PHANTOM · NODE" wordmark. The separator is a node glyph
// (diamond + core) so the brand literally contains a node — tying the
// logotype to the generative sigil identity. Rendered three times: a subtle
// cyan/red chromatic misconvergence under a green master, with a single
// restrained clip-slice animation on mount (see .wordmark-glitch in index.css).
function Mark() {
  const textStyle: React.CSSProperties = {
    fontFamily: "'Space Grotesk', sans-serif",
    fontWeight: 700,
    fontSize: 62,
    letterSpacing: '1.5px',
  };
  return (
    <g>
      <text
        x={292}
        y={70}
        textAnchor="end"
        style={textStyle}
        fill="currentColor"
      >
        PHANTOM
      </text>
      {/* node separator — diamond outline with a bright core */}
      <g
        stroke="currentColor"
        strokeWidth={3}
        fill="none"
        strokeLinejoin="miter"
      >
        <rect x={318} y={36} width={24} height={24} transform="rotate(45 330 48)" />
      </g>
      <circle cx={330} cy={48} r={4.5} fill="currentColor" stroke="none" />
      <text
        x={368}
        y={70}
        textAnchor="start"
        style={textStyle}
        fill="currentColor"
      >
        NODE
      </text>
    </g>
  );
}

export function Wordmark({
  height = 72,
  className = '',
  animate = true,
}: WordmarkProps) {
  // Reduced-motion → skip the one-time glitch-slice, render the clean mark.
  const glitch = animate && !reducedMotion();
  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      height={height}
      width={(height * VB_W) / VB_H}
      role="img"
      aria-label="PHANTOM NODE"
      className={`${glitch ? 'wordmark-glitch' : ''} ${className}`}
      style={{
        // Scale down to fit narrow (mobile) containers instead of overflowing;
        // the intrinsic height/width attrs keep the aspect ratio on desktop.
        maxWidth: '100%',
        height: 'auto',
        overflow: 'visible',
        filter: 'drop-shadow(0 0 6px rgb(var(--color-primary) / 0.45))',
      }}
    >
      {/* chromatic misconvergence — always-on, very subtle */}
      <g
        transform="translate(-1.5 0)"
        style={{ color: 'rgb(var(--color-danger))', mixBlendMode: 'screen', opacity: 0.55 }}
      >
        <Mark />
      </g>
      <g
        transform="translate(1.5 0)"
        style={{ color: 'rgb(var(--color-accent))', mixBlendMode: 'screen', opacity: 0.55 }}
      >
        <Mark />
      </g>
      {/* master */}
      <g style={{ color: 'rgb(var(--color-primary))' }}>
        <Mark />
      </g>
    </svg>
  );
}
