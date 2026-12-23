import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ComponentType } from 'react';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';

/** A server page that needs one permission; the API routes check it again. */
export function guardedPage(path: string, permission: string, Screen: ComponentType) {
  return async function Page({ params }: { params: Promise<{ locale: string }> }) {
    const { locale } = await params;
    if (!hasLocale(routing.locales, locale)) notFound();
    setRequestLocale(locale);
    const access = await pageAccess({ locale, path, permission });
    if (!access.ok) return <ForbiddenPanel user={access.user} />;
    return <Screen />;
  };
}
