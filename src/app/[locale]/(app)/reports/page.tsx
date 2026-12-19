import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { ReportsIndex } from '@/modules/reports/components/reports-index';

export const dynamic = 'force-dynamic';

/** Needs `reports.view`; the list only holds reports whose own permission the user has. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/reports', permission: 'reports.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <ReportsIndex />;
}
