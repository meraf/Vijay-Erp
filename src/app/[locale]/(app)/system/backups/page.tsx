import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { can } from '@/modules/auth/lib/types';
import { BackupsScreen } from '@/modules/backup/components/BackupsScreen';

export const dynamic = 'force-dynamic';

/** Needs `system.backup`; the API routes check it again. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: '/system/backups', permission: 'system.backup' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <BackupsScreen canMaintain={can(access.user, 'system.maintenance')} />;
}
