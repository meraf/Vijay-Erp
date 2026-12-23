import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { can } from '@/modules/auth/lib/types';
import { pageAccess } from '@/modules/auth/server/guard';
import { IntegrityScreen } from '@/modules/weighbridge/components/IntegrityScreen';
import { reportZone } from '@/modules/weighbridge/server/report-routes';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ id?: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/weighbridge/integrity', permission: 'weighbridge.integrity' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  const { id } = await searchParams;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: await reportZone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return <IntegrityScreen initialId={id} today={today} canPrint={can(access.user, 'print.use')} />;
}
