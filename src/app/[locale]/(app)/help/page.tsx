import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { HelpActions } from '@/modules/help/components/HelpActions';
import { HelpList } from '@/modules/help/components/HelpList';

export const dynamic = 'force-dynamic';

/** Role-based help: any signed-in user, topics limited to their permissions. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await pageAccess({ locale, path: '/help' });
  const t = await getTranslations('help');
  return (
    <div className="mx-auto max-w-2xl space-y-4 break-words">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <HelpActions />
      <HelpList />
    </div>
  );
}
