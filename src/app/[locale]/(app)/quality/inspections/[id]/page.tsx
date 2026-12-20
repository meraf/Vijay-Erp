import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { InspectionEntryScreen } from '@/modules/quality/components/InspectionEntryScreen';

export const dynamic = 'force-dynamic';

/** Needs `quality.view`; the form is editable only with `quality.enter`. The API routes check the permission again. */
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/quality/inspections/${id}`, permission: 'quality.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <InspectionEntryScreen id={id} />;
}
