import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { OutputScreen } from '@/modules/batches/components/OutputScreen';

export const dynamic = 'force-dynamic';

/** Needs `batches.output`; the API routes check it again. */
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/batches/${id}/output`, permission: 'batches.output' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <OutputScreen batchId={id} />;
}
