import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { PreferencesScreen } from '@/modules/notifications/components/PreferencesScreen';

export const dynamic = 'force-dynamic';

/** Open to every signed-in user: they only ever see and change their own choices. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await pageAccess({ locale, path: '/notifications/preferences' });
  return <PreferencesScreen />;
}
