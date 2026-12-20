import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { ApprovalsScreen } from '@/modules/quality/components/ApprovalsScreen';

export const dynamic = 'force-dynamic';

/** Needs `quality.approve` or `quality.decide`. The API routes check the permission again. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/quality/approvals`, anyOf: ['quality.approve', 'quality.decide'] });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <ApprovalsScreen />;
}
