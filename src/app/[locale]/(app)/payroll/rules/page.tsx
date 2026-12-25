import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { RulesScreen } from '@/modules/payroll/components/RulesScreen';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const path = '/payroll/rules';
  const access = await pageAccess({ locale, path, permission: 'payroll.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  const edit = await pageAccess({ locale, path, permission: 'payroll.rules' });
  return <RulesScreen canEdit={edit.ok} />;
}
