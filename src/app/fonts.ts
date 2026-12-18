import localFont from 'next/font/local';

// next/font/local needs literal `src` arrays (it is analysed at build time), so the paths are written out.
// The TTFs are copied from @expo-google-fonts by `npm run fonts` (postinstall) into assets/fonts.

export const notoSans = localFont({
  src: [
    { path: '../../assets/fonts/NotoSans-Regular.ttf', weight: '400', style: 'normal' },
    { path: '../../assets/fonts/NotoSans-Bold.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-noto-sans',
  display: 'swap',
  fallback: ['system-ui', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
});

// The script fonts are large: not preloaded; the browser fetches one only when the active language's stack uses it.
export const notoDevanagari = localFont({
  src: [
    { path: '../../assets/fonts/NotoSansDevanagari-Regular.ttf', weight: '400', style: 'normal' },
    { path: '../../assets/fonts/NotoSansDevanagari-Bold.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-noto-devanagari',
  display: 'swap',
  preload: false,
  fallback: ['system-ui', 'sans-serif'],
});

export const notoEthiopic = localFont({
  src: [
    { path: '../../assets/fonts/NotoSansEthiopic-Regular.ttf', weight: '400', style: 'normal' },
    { path: '../../assets/fonts/NotoSansEthiopic-Bold.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-noto-ethiopic',
  display: 'swap',
  preload: false,
  fallback: ['system-ui', 'sans-serif'],
});

export const fontVariables = [notoSans.variable, notoDevanagari.variable, notoEthiopic.variable].join(' ');
