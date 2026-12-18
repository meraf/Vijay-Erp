import localFont from 'next/font/local';

// The TTFs are copied from @expo-google-fonts by `npm run fonts` (postinstall) into assets/fonts.
const weights = (family: string) => [
  { path: `../../assets/fonts/${family}-Regular.ttf`, weight: '400', style: 'normal' },
  { path: `../../assets/fonts/${family}-Bold.ttf`, weight: '700', style: 'normal' },
] as const;

export const notoSans = localFont({
  src: [...weights('NotoSans')],
  variable: '--font-noto-sans',
  display: 'swap',
  fallback: ['system-ui', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
});

// The script fonts are large: not preloaded; the browser fetches one only when the active language's stack uses it.
export const notoDevanagari = localFont({
  src: [...weights('NotoSansDevanagari')],
  variable: '--font-noto-devanagari',
  display: 'swap',
  preload: false,
  fallback: ['system-ui', 'sans-serif'],
});

export const notoEthiopic = localFont({
  src: [...weights('NotoSansEthiopic')],
  variable: '--font-noto-ethiopic',
  display: 'swap',
  preload: false,
  fallback: ['system-ui', 'sans-serif'],
});

export const fontVariables = [notoSans.variable, notoDevanagari.variable, notoEthiopic.variable].join(' ');
