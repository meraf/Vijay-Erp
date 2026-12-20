import { useTranslations } from 'next-intl';
import { StatusPill } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { typeSummary, type TypeCount } from '../lib/overview';

export interface StockByTypeData { byType: TypeCount[] }

/** Dashboard card: item counts per type with how many are low or out. Server-rendered, no client code. */
export function StockByTypeWidget({ data }: { data: StockByTypeData }) {
  const t = useTranslations('inv.dashboard');
  const tt = useTranslations('inventory.types');
  const rows = typeSummary(data.byType);
  if (rows.length === 0) return <p className="text-muted-foreground">{t('noItems')}</p>;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y divide-border">
        {rows.map((r) => (
          <li key={r.type} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0 break-words font-semibold">{tt(r.type as never)}</span>
            <span className="flex flex-wrap items-center justify-end gap-2 text-sm tabular-nums">
              <span className="text-muted-foreground">{t('itemCount', { n: r.items })}</span>
              {r.out > 0 ? <StatusPill tone="danger">{t('out')}: {r.out}</StatusPill> : null}
              {r.low > 0 ? <StatusPill tone="warning">{t('low')}: {r.low}</StatusPill> : null}
              {r.attention === 0 && r.items > 0 ? <StatusPill tone="success">{t('okShort')}</StatusPill> : null}
            </span>
          </li>
        ))}
      </ul>
      <Link href="/inventory/stock" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">{t('open')}</Link>
    </div>
  );
}
