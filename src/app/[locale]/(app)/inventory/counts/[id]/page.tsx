import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { CountDetailScreen } from '@/modules/inventory/components/CountDetailScreen';

export const dynamic = 'force-dynamic';

/** Needs `inventory.view`; the API routes check it again. */
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/inventory/counts', permission: 'inventory.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <CountDetailScreen id={id} />;
}
