import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { can } from '@/modules/auth/lib/types';
import { pageAccess } from '@/modules/auth/server/guard';
import { PeriodsScreen } from '@/modules/payroll/components/PeriodsScreen';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/payroll/periods', permission: 'payroll.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <PeriodsScreen canRun={can(access.user, 'payroll.run')} />;
}
