import type { Metadata, Viewport } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { fontVariables } from '@/app/fonts';
import { routing } from '@/i18n/routing';
import { AuthBoundary } from '@/modules/auth/components/AuthBoundary';
import { cn } from '@/lib/cn';
import { Providers } from './providers';
import '@/styles/globals.css';

type Params = { params: Promise<{ locale: string }> };

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#1e4d8c' }, { media: '(prefers-color-scheme: dark)', color: '#090e18' }] };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'shell' });
  return {
    title: t('productName'),
    description: t('tagline'),
    manifest: '/manifest.webmanifest',
    icons: { icon: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }], apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }] },
    appleWebApp: { capable: true, title: t('productName'), statusBarStyle: 'default' },
  };
}

/** Sets the dark class before first paint when the theme cookie is 'dark', or 'system' (default) and the device prefers dark. */
const themeScript = `(function(){try{var m=document.cookie.match(/(?:^|; )theme=([^;]+)/);var t=m?m[1]:'system';var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default async function LocaleLayout({ children, params }: { children: ReactNode } & Params) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [messages, jar] = await Promise.all([getMessages(), cookies()]);
  const dark = jar.get('theme')?.value === 'dark';

  return (
    <html lang={locale} dir="ltr" className={cn(fontVariables, dark && 'dark')} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Providers>
            <AuthBoundary>{children}</AuthBoundary>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
