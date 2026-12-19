import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { db } from '@/db/client';
import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { AuthShell } from '@/modules/auth/components/AuthShell';
import { LoginForm } from '@/modules/auth/components/LoginForm';
import { nextQuery, postLoginTarget } from '@/modules/auth/lib/public-paths';
import { landingPath } from '@/modules/auth/server/landing';
import { getCurrentUser } from '@/modules/auth/server/current';
import { needsSetup } from '@/modules/auth/server/setup';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string | string[] }> };

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const raw = (await searchParams).next;
  const next = Array.isArray(raw) ? raw[0] : raw;

  const user = await getCurrentUser().catch(() => null);
  if (user) redirect({ href: postLoginTarget({ next, landing: landingPath(user), mustChangePassword: user.mustChangePassword }), locale });
  const firstRun = await needsSetup(db).catch(() => false);
  if (firstRun) redirect({ href: '/setup', locale });

  const t = await getTranslations('auth.login');
  return (
    <AuthShell locale={locale} switchHref={`/login${nextQuery(next)}`} title={t('title')} description={t('description')}>
      <LoginForm next={next} />
    </AuthShell>
  );
}
