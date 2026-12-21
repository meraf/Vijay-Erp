import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { db } from '@/db/client';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { StockScreen } from '@/modules/inventory/components/StockScreen';
import { stockOverview } from '@/modules/inventory/server/queries';
import type { Executor } from '@/modules/inventory/server/sql';

export const dynamic = 'force-dynamic';

/** Needs `inventory.view`; the API routes check it again. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/inventory/stock', permission: 'inventory.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  // First page of the default view, loaded here so the screen paints with data instead of a spinner. JSON round trip = the same shape the API sends.
  const first = await stockOverview(db as unknown as Executor, { level: 'all', sort: 'code', dir: 'asc', page: 1, pageSize: 25 }).catch(() => null);
  return <StockScreen initial={first ? JSON.parse(JSON.stringify(first)) : undefined} />;
}
