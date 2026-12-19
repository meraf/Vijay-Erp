import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { OfflineActions } from '@/modules/offline/components/offline-actions';

// Static per language: this page is stored on the device by the service worker and shown when a page cannot be loaded.
export const dynamic = 'force-static';
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function OfflinePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('pwa.offlinePage');
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-6 px-6 py-10 text-center">
      <h1 className="text-balance break-words text-2xl font-bold">{t('title')}</h1>
      <p className="text-pretty break-words text-base text-muted-foreground">{t('description')}</p>
      <OfflineActions />
    </main>
  );
}
