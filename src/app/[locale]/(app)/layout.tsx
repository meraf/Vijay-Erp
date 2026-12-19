import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { getCurrentUser } from '@/modules/auth/server/current';

export const dynamic = 'force-dynamic';

/** Frame for every signed-in page. Nobody signed in goes to sign-in; a forced password change goes first. */
export default async function AppLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) redirect({ href: '/login', locale });
  if (user!.mustChangePassword) redirect({ href: '/change-password', locale });
  return <AppShell>{children}</AppShell>;
}
