import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { can } from '@/modules/auth/lib/types';
import { pageAccess } from '@/modules/auth/server/guard';
import { visibleTopics } from '@/modules/help/lib/topics';

export const dynamic = 'force-dynamic';

/** Role-based help: any signed-in user, topics limited to their permissions. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const { user } = await pageAccess({ locale, path: '/help' });
  const t = await getTranslations('help');
  return (
    <div className="mx-auto max-w-2xl space-y-3 break-words">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      {visibleTopics((p) => can(user, p)).map(({ id }) => (
        <details key={id} open={id === 'start'} className="rounded-lg border px-4 dark:border-slate-700">
          <summary className="min-h-11 cursor-pointer py-3 font-medium">{t(`topics.${id}.title`)}</summary>
          <p className="pb-4 leading-relaxed">{t(`topics.${id}.body`)}</p>
        </details>
      ))}
    </div>
  );
}
