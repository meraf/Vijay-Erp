import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { serverEnv } from '@/config/env';
import { db } from '@/db/client';
import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { AuthShell } from '@/modules/auth/components/AuthShell';
import { SetupForm } from '@/modules/auth/components/SetupForm';
import { needsSetup } from '@/modules/auth/server/setup';
import { loadAuthSettings } from '@/modules/auth/server/settings';

export const dynamic = 'force-dynamic';

/** Open only while the system has no users; afterwards it sends people to sign-in. */
export default async function SetupPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (!(await needsSetup(db))) redirect({ href: '/login', locale });
  const settings = await loadAuthSettings(db);
  const t = await getTranslations('auth.setup');
  return (
    <AuthShell locale={locale} switchHref="/setup" title={t('title')} description={t('description')}>
      <SetupForm minLength={settings.passwordMinLength} tokenRequired={Boolean(serverEnv().SETUP_TOKEN)} />
    </AuthShell>
  );
}
