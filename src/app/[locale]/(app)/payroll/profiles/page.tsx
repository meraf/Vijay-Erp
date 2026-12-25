import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { ProfilesScreen } from '@/modules/payroll/components/ProfilesScreen';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const path = '/payroll/profiles';
  const access = await pageAccess({ locale, path, permission: 'payroll.profiles' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  const bank = await pageAccess({ locale, path, permission: 'payroll.bank_details' });
  return <ProfilesScreen canBank={bank.ok} />;
}
