import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { SheetScreen } from '@/modules/attendance/components/SheetScreen';
import { pageAccess } from '@/modules/auth/server/guard';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/attendance/sheets/${id}`, permission: 'attendance.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <SheetScreen id={id} />;
}
