import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { can } from '@/modules/auth/lib/types';
import { ReviewClose } from '@/modules/weighbridge/components/ReviewClose';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/weighbridge/transactions/${id}/review`, permission: 'weighbridge.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <ReviewClose id={id} canClose={can(access.user, 'weighbridge.close')} canOverride={can(access.user, 'weighbridge.override')} />;
}
