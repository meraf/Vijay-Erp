import type { Config } from 'tailwindcss';

const channel = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
const pair = (name: string) => ({ DEFAULT: channel(name), foreground: channel(`${name}-foreground`) });

/** Design tokens live in src/styles/globals.css as space-separated RGB channels so opacity modifiers work. */
const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: channel('background'),
        foreground: channel('foreground'),
        surface: { DEFAULT: channel('card'), raised: channel('surface-raised'), sunken: channel('surface-sunken') },
        card: pair('card'),
        popover: pair('popover'),
        muted: { DEFAULT: channel('muted'), foreground: channel('muted-foreground'), subtle: channel('subtle-foreground') },
        sidebar: { DEFAULT: channel('sidebar'), active: channel('sidebar-active'), foreground: channel('sidebar-foreground'), muted: channel('sidebar-muted') },
        border: { DEFAULT: channel('border'), strong: channel('border-strong') },
        input: channel('input'),
        ring: channel('ring'),
        primary: { ...pair('primary'), soft: channel('primary-soft'), dark: channel('primary-dark') },
        accent: { ...pair('accent'), soft: channel('accent-soft') },
        success: { ...pair('success'), soft: channel('success-soft'), solid: channel('success-solid') },
        warning: { ...pair('warning'), soft: channel('warning-soft'), solid: channel('warning-solid') },
        danger: { ...pair('danger'), soft: channel('danger-soft'), solid: channel('danger-solid') },
      },
      fontFamily: { sans: ['var(--font-script)'] },
      borderRadius: { sm: 'var(--radius-sm)', md: 'var(--radius-md)', lg: 'var(--radius-lg)', xl: 'var(--radius-xl)' },
      boxShadow: { sm: 'var(--shadow-sm)', md: 'var(--shadow-md)', lg: 'var(--shadow-lg)' },
      height: { control: 'var(--control-h)', 'control-lg': 'var(--control-h-lg)' },
      minHeight: { touch: '2.75rem', control: 'var(--control-h)', 'control-lg': 'var(--control-h-lg)' },
      minWidth: { touch: '2.75rem' },
      spacing: { gutter: 'var(--gutter)', 'field-gap': 'var(--field-gap)' },
      keyframes: {
        spin: { to: { transform: 'rotate(360deg)' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'pop-in': { from: { opacity: '0', transform: 'scale(0.97)' }, to: { opacity: '1', transform: 'scale(1)' } },
      },
      animation: { 'fade-in': 'fade-in 120ms ease-out', 'pop-in': 'pop-in 120ms ease-out' },
    },
  },
  plugins: [],
};

export default config;
