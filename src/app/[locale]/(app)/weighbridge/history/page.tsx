import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { can } from '@/modules/auth/lib/types';
import { pageAccess } from '@/modules/auth/server/guard';
import { HistoryScreen } from '@/modules/weighbridge/components/HistoryScreen';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/weighbridge/history', permission: 'weighbridge.reports' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <HistoryScreen canPrint={can(access.user, 'print.use')} canReprint={can(access.user, 'weighbridge.reprint')} />;
}
