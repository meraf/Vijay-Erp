import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { listBatches } from '@/modules/batches/server/batches';
import { BatchRegisterScreen } from '@/modules/batches/components/BatchRegisterScreen';

export const dynamic = 'force-dynamic';

/** Needs `batches.view`; the API routes check it again. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/batches`, permission: 'batches.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  const first = await listBatches({}, { limit: 25, offset: 0, sort: 'production_date', direction: 'desc' }).then((r) => ({ ...r, page: 1, pageSize: 25 })).catch(() => null);
  return <BatchRegisterScreen initial={first ? JSON.parse(JSON.stringify(first)) : undefined} />;
}
