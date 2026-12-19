import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { AuditScreen } from '@/modules/audit/components/AuditScreen';
import { pageAccess } from '@/modules/auth/server/guard';

export const dynamic = 'force-dynamic';

/** Needs `audit.view`; the API routes check it again. Landing page of the auditor role. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/audit', permission: 'audit.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <AuditScreen />;
}
