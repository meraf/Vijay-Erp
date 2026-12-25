import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { can } from '@/modules/auth/lib/types';
import { SyncScreen } from '@/modules/sync/components/SyncScreen';

export const dynamic = 'force-dynamic';

/** Needs `sync.view`; pausing needs `sync.manage` (the API checks both again). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/sync', permission: 'sync.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <SyncScreen canManage={can(access.user, 'sync.manage')} />;
}
