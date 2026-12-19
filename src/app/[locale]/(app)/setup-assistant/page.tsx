import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { SetupAssistant } from '@/modules/setup/components/SetupAssistant';

export const dynamic = 'force-dynamic';

/** Needs `settings.view`; confirming a step needs `settings.manage` (the API checks both again). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/setup-assistant', permission: 'settings.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <SetupAssistant />;
}
