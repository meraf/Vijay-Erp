import localFont from 'next/font/local';

// Web fonts are small woff2 files (Inter latin ~48 KB, one script font only when the language needs it).
// The big TTFs in assets/fonts are only used by the PDF engine on the server.

export const inter = localFont({
  src: [
    { path: './fonts/Inter-latin-var.woff2', weight: '100 900', style: 'normal' },
  ],
  variable: '--font-inter',
  display: 'swap',
  fallback: ['system-ui', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
});

// Scripts: not preloaded; the browser fetches one only when the active language's stack uses it.
export const notoDevanagari = localFont({
  src: [
    { path: './fonts/NotoDevanagari-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/NotoDevanagari-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-noto-devanagari',
  display: 'swap',
  preload: false,
  fallback: ['system-ui', 'sans-serif'],
});

export const notoEthiopic = localFont({
  src: [
    { path: './fonts/NotoEthiopic-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/NotoEthiopic-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-noto-ethiopic',
  display: 'swap',
  preload: false,
  fallback: ['system-ui', 'sans-serif'],
});

export const fontVariables = [inter.variable, notoDevanagari.variable, notoEthiopic.variable].join(' ');
