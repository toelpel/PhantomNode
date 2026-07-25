import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // The colour scale points straight at the `--color-*` custom properties in
      // the `:root` block of index.css — the single source of truth. Those hold
      // space-separated RGB channels, so `rgb(var(--x) / <alpha-value>)` lets
      // Tailwind's opacity modifiers (text-muted/60, bg-primary-ghost/20, …)
      // keep working AND makes a runtime theme override reach every utility class.
      // Never hard-code a hex that has a token here; edit the variable instead.
      colors: {
        background: 'rgb(var(--color-background) / <alpha-value>)',
        surface: 'rgb(var(--color-surface) / <alpha-value>)',
        'surface-raised': 'rgb(var(--color-surface-raised) / <alpha-value>)',
        border: 'rgb(var(--color-border) / <alpha-value>)',
        'border-hot': 'rgb(var(--color-border-hot) / <alpha-value>)',
        primary: 'rgb(var(--color-primary) / <alpha-value>)',
        'primary-dim': 'rgb(var(--color-primary-dim) / <alpha-value>)',
        'primary-ghost': 'rgb(var(--color-primary-ghost) / <alpha-value>)',
        text: 'rgb(var(--color-text) / <alpha-value>)',
        accent: 'rgb(var(--color-accent) / <alpha-value>)',
        danger: 'rgb(var(--color-danger) / <alpha-value>)',
        'trace-warm': 'rgb(var(--color-trace-warm) / <alpha-value>)',
        muted: 'rgb(var(--color-muted) / <alpha-value>)',
        warn: 'rgb(var(--color-warn) / <alpha-value>)',
        helix: 'rgb(var(--color-helix) / <alpha-value>)',
        vance: 'rgb(var(--color-vance) / <alpha-value>)',
        darknet: 'rgb(var(--color-darknet) / <alpha-value>)',
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
        display: ['Space Grotesk', 'sans-serif'],
      },
      borderRadius: {
        none: '0',
        sm: '0',
        DEFAULT: '0',
        md: '0',
        lg: '0',
        xl: '0',
        '2xl': '0',
        '3xl': '0',
        full: '0',
      },
    },
  },
  plugins: [],
} satisfies Config;
