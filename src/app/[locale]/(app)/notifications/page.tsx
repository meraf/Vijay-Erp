import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { NotificationsScreen } from '@/modules/notifications/components/NotificationsScreen';

export const dynamic = 'force-dynamic';

/** Open to every signed-in user; the list only holds what is addressed to them or their roles. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await pageAccess({ locale, path: '/notifications' });
  return <NotificationsScreen />;
}
