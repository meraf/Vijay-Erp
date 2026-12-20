import { useLocale, useTranslations } from 'next-intl';
import { StatusPill } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { localizedName } from '@/modules/masterdata/lib/names';
import { groupDigits, trimZeros } from '../lib/screen-logic';
import type { StockOverview } from '../server/queries';

export interface StockAlertsData { rows: StockOverview['rows']; lowCount: number; outCount: number }

/** Dashboard card: the items that are out of stock or low, worst first. Server-rendered, no client code. */
export function StockAlertsWidget({ data }: { data: StockAlertsData }) {
  const t = useTranslations('inv.dashboard');
  const ts = useTranslations('inventory.stockStatus');
  const locale = useLocale();
  const total = data.lowCount + data.outCount;
  if (total === 0) return <p className="text-muted-foreground">{t('allGood')}</p>;
  const hidden = total - data.rows.length;
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap gap-2 text-sm">
        {data.outCount > 0 ? <StatusPill tone="danger">{t('out')}: {data.outCount}</StatusPill> : null}
        {data.lowCount > 0 ? <StatusPill tone="warning">{t('low')}: {data.lowCount}</StatusPill> : null}
      </p>
      <ul className="flex flex-col divide-y divide-border">
        {data.rows.map((r) => (
          <li key={r.itemId}>
            <Link href={`/inventory/stock/${r.itemId}`} className="flex min-h-11 items-center justify-between gap-3 py-2">
              <span className="min-w-0 break-words"><span className="font-semibold">{localizedName(r, locale)}</span> <span className="text-sm text-muted-foreground">{r.code}</span></span>
              <span className="shrink-0 text-end text-sm tabular-nums">
                <span className={r.level === 'out' ? 'font-semibold text-danger' : 'font-semibold text-warning'}>{groupDigits(trimZeros(r.onHand))} {r.unit}</span>
                <span className="block text-muted-foreground">{ts(r.level === 'out' ? 'out' : 'low')}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {hidden > 0 ? <p className="text-sm text-muted-foreground">{t('more', { n: hidden })}</p> : null}
      <Link href="/inventory/stock" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">{t('open')}</Link>
    </div>
  );
}
