import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { TemplatesScreen } from '@/modules/quality/components/TemplatesScreen';

export const dynamic = 'force-dynamic';

/** Needs `quality.templates`. The API routes check the permission again. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/quality/templates`, permission: 'quality.templates' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <TemplatesScreen />;
}
