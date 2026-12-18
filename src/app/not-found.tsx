import { getTranslations } from 'next-intl/server';
import { fontVariables } from '@/app/fonts';
import { defaultLocale } from '@/i18n/routing';
import '@/styles/globals.css';

/** Only reached for URLs outside any language prefix (for example a missing file); the middleware sends everything else to /<locale>. */
export default async function GlobalNotFound() {
  const t = await getTranslations({ locale: defaultLocale, namespace: 'shell.notFound' });
  return (
    <html lang={defaultLocale} className={fontVariables}>
      <body className="grid min-h-dvh place-items-center bg-background p-6 text-foreground">
        <main className="max-w-md text-center">
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="mt-2 text-muted-foreground">{t('description')}</p>
        </main>
      </body>
    </html>
  );
}
