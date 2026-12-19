import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { settingsEntries } from '@/generated/settings.gen';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { SettingsScreen } from '@/modules/settings/components/SettingsScreen';
import { toMeta } from '@/modules/settings/lib/registry';

export const dynamic = 'force-dynamic';

/** Needs `settings.view`; saving needs `settings.manage` (the API checks both again). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/settings', permission: 'settings.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <SettingsScreen metas={toMeta(settingsEntries)} />;
}
