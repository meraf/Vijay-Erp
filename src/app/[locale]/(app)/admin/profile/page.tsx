import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { db } from '@/db/client';
import { routing } from '@/i18n/routing';
import { ProfileScreen } from '@/modules/auth/components/admin/ProfileScreen';
import { pageAccess } from '@/modules/auth/server/guard';
import { loadAuthSettings } from '@/modules/auth/server/settings';

export const dynamic = 'force-dynamic';

/** Open to every signed-in user: their own name, e-mail, language and password. */
export default async function ProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await pageAccess({ locale, path: '/admin/profile' });
  const settings = await loadAuthSettings(db);
  return <ProfileScreen minLength={settings.passwordMinLength} />;
}
