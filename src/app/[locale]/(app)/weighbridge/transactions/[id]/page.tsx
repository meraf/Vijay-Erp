import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { can } from '@/modules/auth/lib/types';
import { pageAccess } from '@/modules/auth/server/guard';
import { db } from '@/db/client';
import type { Executor } from '@/modules/inventory/server/sql';
import { VisitReport } from '@/modules/weighbridge/components/VisitReport';
import { PRINT_ENTITY } from '@/modules/weighbridge/lib/print';
import { countPrints } from '@/modules/weighbridge/server/history';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await pageAccess({ locale, path: `/weighbridge/transactions/${id}`, permission: 'weighbridge.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  const tx = db as unknown as Executor;
  const [full, slip] = await Promise.all([countPrints(tx, PRINT_ENTITY.full, id), countPrints(tx, PRINT_ENTITY.arrival_slip, id)]);
  const has = (permission: string) => can(access.user, permission);
  return (
    <VisitReport id={id} printed={{ full: full > 0, slip: slip > 0 }} rights={{
      print: has('print.use'), reprint: has('weighbridge.reprint'), close: has('weighbridge.close'), integrity: has('weighbridge.integrity'),
      history: has('weighbridge.reports'), photos: has('evidence.view'), stock: has('inventory.view'), cancel: has('weighbridge.cancel'),
    }} />
  );
}
