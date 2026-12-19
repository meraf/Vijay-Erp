import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { ImportScreen } from '@/modules/masterdata/components/ImportScreen';

export const dynamic = 'force-dynamic';

/** Needs `masterdata.manage`; the API routes check it again. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/masterdata/import', permission: 'masterdata.manage' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <ImportScreen />;
}
