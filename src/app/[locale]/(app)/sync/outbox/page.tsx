import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { OutboxView } from '@/modules/offline/components/outbox-view';

export const dynamic = 'force-dynamic';

/** Open to every signed-in user: it only shows what is waiting on this device. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await pageAccess({ locale, path: '/sync/outbox' });
  return <OutboxView />;
}
