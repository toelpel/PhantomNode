import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: '#07090c',
        surface: '#0e1116',
        'surface-raised': '#151a21',
        border: '#232b38',
        'border-hot': '#2f3d4f',
        primary: '#33ff99',
        'primary-dim': '#0f8f5a',
        'primary-ghost': '#0a4d33',
        text: '#c8d4cc',
        accent: '#00c8ff',
        danger: '#ff2d55',
        'trace-warm': '#ffb020',
        muted: '#5a6b62',
        warn: '#ffaa00',
        helix: '#00c8ff',
        vance: '#e0a020',
        darknet: '#6644cc',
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
