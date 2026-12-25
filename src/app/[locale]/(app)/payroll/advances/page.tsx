import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { db } from '@/db/client';
import { AdvancesScreen } from '@/modules/payroll/components/AdvancesScreen';
import { listProfiles } from '@/modules/payroll/server/setup';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const path = '/payroll/advances';
  const access = await pageAccess({ locale, path, permission: 'payroll.advances' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  const people = (await listProfiles(db)) as { id: string; code: string; names: Record<string, string> }[];
  return <AdvancesScreen people={people.map(({ id, code, names }) => ({ id, code, names }))} />;
}
