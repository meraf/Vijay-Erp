import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { CertificatesScreen } from '@/modules/quality/components/CertificatesScreen';

export const dynamic = 'force-dynamic';

/** Needs `quality.view`; issue, supersede and revoke check their own permissions. The API routes check the permission again. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ search?: string }> }) {
  const { locale } = await params;
  const { search } = await searchParams;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/quality/certificates`, permission: 'quality.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <CertificatesScreen initialSearch={(search ?? '').slice(0, 60)} />;
}
