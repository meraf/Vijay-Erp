import type { Config } from 'tailwindcss';

const channel = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

/** Minimal tokens for the first pages; the full design system arrives in Step 01b. */
const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: channel('background'),
        foreground: channel('foreground'),
        card: channel('card'),
        muted: { DEFAULT: channel('muted'), foreground: channel('muted-foreground') },
        border: channel('border'),
        primary: { DEFAULT: channel('primary'), foreground: channel('primary-foreground') },
      },
      fontFamily: {
        sans: ['var(--font-script)'],
      },
      minHeight: { touch: '2.75rem' },
      minWidth: { touch: '2.75rem' },
    },
  },
  plugins: [],
};

export default config;
