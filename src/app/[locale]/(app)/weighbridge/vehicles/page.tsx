import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { VehiclesScreen } from '@/modules/weighbridge/components/VehiclesScreen';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string | string[] }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/weighbridge/vehicles', permission: 'weighbridge.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  const { q } = await searchParams;
  const initialQuery = typeof q === 'string' ? q.slice(0, 80) : '';
  // Keyed so that a second search result opened from this page replaces the filter.
  return <VehiclesScreen key={initialQuery} initialQuery={initialQuery} />;
}
