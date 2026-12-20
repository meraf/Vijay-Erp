import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { LedgerScreen } from '@/modules/inventory/components/LedgerScreen';

export const dynamic = 'force-dynamic';

/** Needs `inventory.view`; the API routes check it again. */
export default async function Page({ params }: { params: Promise<{ locale: string; itemId: string }> }) {
  const { locale, itemId } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/inventory/stock', permission: 'inventory.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  if (!/^[0-9a-f-]{36}$/i.test(itemId)) notFound();
  return <LedgerScreen itemId={itemId} />;
}
