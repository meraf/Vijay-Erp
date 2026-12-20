import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { BatchDetailScreen } from '@/modules/batches/components/BatchDetailScreen';

export const dynamic = 'force-dynamic';

/** Needs `batches.view`; the API routes check it again. */
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/batches/${id}`, permission: 'batches.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <BatchDetailScreen id={id} />;
}
