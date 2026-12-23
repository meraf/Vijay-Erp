import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { PassCapture } from '@/modules/weighbridge/components/PassCapture';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ pass?: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const path = `/weighbridge/gate/${id}`;
  const access = await pageAccess({ locale, path, permission: 'weighbridge.operate' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  const manual = await pageAccess({ locale, path, permission: 'weighbridge.manual_weight' });
  const configure = await pageAccess({ locale, path, permission: 'cameras.configure' });
  const kind = (await searchParams).pass === 'departure' ? 'departure' : 'arrival';
  return <PassCapture key={`${id}-${kind}`} transactionId={id} kind={kind} canEnterManual={manual.ok} canConfigure={configure.ok} />;
}
