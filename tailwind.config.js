import typography from '@tailwindcss/typography';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#1E1B16',
        'ink-raised': '#262219',
        paper: '#E8E3D3',
        'paper-dim': '#DAD4C0',
        stamp: '#AA2B20',
        khaki: '#6B6B45',
        evidence: '#2F6F6B',
        pencil: '#9B9480',
      },
      fontFamily: {
        display: ['"Special Elite"', 'ui-serif', 'serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      keyframes: {
        'stamp-in': {
          '0%': { transform: 'scale(2.2) rotate(-10deg)', opacity: '0' },
          '60%': { transform: 'scale(0.96) rotate(-2deg)', opacity: '1' },
          '100%': { transform: 'scale(1) rotate(-2deg)', opacity: '1' },
        },
        'folder-open': {
          '0%': { transform: 'translateY(6px) scale(0.98)', opacity: '0.4' },
          '100%': { transform: 'translateY(0) scale(1)', opacity: '1' },
        },
      },
      animation: {
        'stamp-in': 'stamp-in 260ms ease-out',
        'folder-open': 'folder-open 220ms ease-out',
      },
    },
  },
  plugins: [typography],
};
