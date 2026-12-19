import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { db } from '@/db/client';
import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { AuthShell } from '@/modules/auth/components/AuthShell';
import { ChangePasswordForm } from '@/modules/auth/components/ChangePasswordForm';
import { SignOutButton } from '@/modules/auth/components/SignOutButton';
import { getCurrentUser } from '@/modules/auth/server/current';
import { loadAuthSettings } from '@/modules/auth/server/settings';

export const dynamic = 'force-dynamic';

/** For any signed-in user; the only page (besides sign-out) open to someone who must change the password. */
export default async function ChangePasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) redirect({ href: '/login', locale });
  const settings = await loadAuthSettings(db);
  const t = await getTranslations('auth.changePassword');
  return (
    <AuthShell locale={locale} switchHref="/change-password" title={t('title')} description={user!.mustChangePassword ? t('mustChange') : t('description')}>
      <div className="flex flex-col gap-6">
        <ChangePasswordForm minLength={settings.passwordMinLength} />
        <SignOutButton variant="ghost" />
      </div>
    </AuthShell>
  );
}
