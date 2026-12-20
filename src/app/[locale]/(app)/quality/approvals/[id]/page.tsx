import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { ApprovalDetailScreen } from '@/modules/quality/components/ApprovalDetailScreen';

export const dynamic = 'force-dynamic';

/** Needs `quality.approve` or `quality.decide`; each button checks its own permission. The API routes check the permission again. */
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/quality/approvals/${id}`, anyOf: ['quality.approve', 'quality.decide'] });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <ApprovalDetailScreen id={id} />;
}
