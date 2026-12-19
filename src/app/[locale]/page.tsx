import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { NoAccessView } from '@/modules/auth/components/NoAccessView';
import { landingFor } from '@/modules/auth/lib/roles';
import { getCurrentUser } from '@/modules/auth/server/current';

export const dynamic = 'force-dynamic';

/** `/<language>`: everyone is sent where their role starts; a user with no usable page sees the "no access yet" screen. */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) redirect({ href: '/login', locale });
  if (user!.mustChangePassword) redirect({ href: '/change-password', locale });
  const landing = landingFor(user!);
  if (landing !== '/') redirect({ href: landing, locale });
  return <NoAccessView />;
}
