import { BadgeCheck, Boxes, Layers, Truck, type LucideIcon } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Card, CardContent, CardHeader, CardTitle, StatusPill, type StatusTone } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import type { Kpi, Overview } from '../server/overview';

const UNIT_T = 't';

const ICON: Record<Kpi['type'], { Icon: LucideIcon; chip: string }> = {
  raw_material: { Icon: Boxes, chip: 'bg-accent-soft text-accent' },
  scrap: { Icon: Truck, chip: 'bg-primary-soft text-primary-dark' },
  finished_product: { Icon: Layers, chip: 'bg-success-soft text-success' },
};

function Kpi({ label, value, unit, icon, pill, pillTone, note }: { label: string; value: string; unit: string; icon: { Icon: LucideIcon; chip: string }; pill: string; pillTone: StatusTone; note: string }) {
  const { Icon, chip } = icon;
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-muted-foreground">{label}</span>
        <span aria-hidden="true" className={cn('grid size-8 place-items-center rounded-lg', chip)}><Icon className="size-4" /></span>
      </div>
      <p className="flex items-baseline gap-1.5 tabular-nums"><span className="text-[28px] font-bold leading-none tracking-tight">{value}</span><span className="text-sm text-muted-foreground">{unit}</span></p>
      <div className="flex flex-col items-start gap-1.5"><StatusPill tone={pillTone}>{pill}</StatusPill><span className="text-xs text-muted-foreground">{note}</span></div>
    </Card>
  );
}

/** Figma "Dashboard": four KPI cards, the production chart and the quality queue. Server-rendered, no client code. */
export async function OverviewSection({ data, canBatches, canQuality }: { data: Overview; canBatches: boolean; canQuality: boolean }) {
  const [t, inv, bat, format] = await Promise.all([getTranslations('dashboard.overview'), getTranslations('inventory.types'), getTranslations('batches.status'), getFormatter()]);
  const n = (v: number, max = 1) => format.number(v, { maximumFractionDigits: max, minimumFractionDigits: v > 0 && max > 0 && v < 10 ? 0 : 0 });
  const tons = (v: number) => [n(v), UNIT_T].join(' ');
  const max = Math.max(...data.output.days.map((d) => d.tons), 0.001);
  const day = (iso: string) => format.dateTime(new Date(`${iso}T00:00:00Z`), { day: 'numeric', month: 'short', timeZone: 'UTC' });

  return (
    <div className="flex flex-col gap-4">
      <section aria-label={t('kpiLabel')} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.kpis.map((k) => {
          const attention = k.low + k.out;
          const finished = k.type === 'finished_product';
          const pill = finished ? (data.heldTons > 0 ? t('onHoldQty', { qty: n(data.heldTons) }) : t('nothingHeld')) : attention > 0 ? t('belowMin', { count: attention }) : t('allAbove');
          const tone: StatusTone = finished ? (data.heldTons > 0 ? 'warning' : 'success') : attention > 0 ? 'warning' : 'success';
          return (
            <Kpi key={k.type} label={inv(k.type)} value={n(k.tons)} unit={k.pieces > 0 ? `${UNIT_T} + ${n(k.pieces, 0)} pcs` : UNIT_T} icon={ICON[k.type]} pill={pill} pillTone={tone} note={t('itemsTracked', { count: k.items })} />
          );
        })}
        <Kpi label={t('outputToday')} value={n(data.output.todayTons)} unit={UNIT_T} icon={{ Icon: BadgeCheck, chip: 'bg-success-soft text-success' }} pill={t('batchesToday', { count: data.output.todayBatches })} pillTone={data.output.todayBatches > 0 ? 'success' : 'neutral'} note={t('chartTotal', { qty: n(data.output.totalTons) })} />
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader>
            <CardTitle as="h2">{t('chartTitle')}</CardTitle>
            <p className="text-[13px] text-muted-foreground">{t('chartSub')}</p>
          </CardHeader>
          <CardContent>
            {data.output.totalTons === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">{t('chartEmpty')}</p>
            ) : (
              <>
                <div role="img" aria-label={`${t('chartTitle')}: ${t('chartTotal', { qty: n(data.output.totalTons) })}`} className="flex h-48 items-end gap-1.5 border-b border-border pb-px sm:gap-2">
                  {data.output.days.map((d, i) => (
                    <div key={d.date} title={`${day(d.date)}: ${tons(d.tons)}`} className="flex h-full min-w-0 flex-1 flex-col justify-end">
                      <div className={cn('w-full rounded-t-md', i === data.output.days.length - 1 ? 'bg-primary' : 'bg-primary/35')} style={{ height: `${Math.max(d.tons > 0 ? 3 : 0, (d.tons / max) * 100)}%` }} />
                    </div>
                  ))}
                </div>
                <div aria-hidden="true" className="mt-2 flex gap-1.5 text-[10px] text-muted-foreground sm:gap-2">
                  {data.output.days.map((d, i) => <span key={d.date} className="min-w-0 flex-1 truncate text-center">{i % 2 === 0 ? day(d.date) : ''}</span>)}
                </div>
                <table className="sr-only"><tbody>{data.output.days.map((d) => <tr key={d.date}><th scope="row">{day(d.date)}</th><td>{tons(d.tons)}</td></tr>)}</tbody></table>
              </>
            )}
          </CardContent>
        </Card>

        {canBatches || canQuality ? (
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle as="h2">{t('qualityTitle')}</CardTitle>
              <p className="text-[13px] text-muted-foreground">{t('qualitySub')}</p>
            </CardHeader>
            <CardContent>
              {data.quality.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">{t('qualityEmpty')}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {data.quality.map((q) => (
                    <li key={q.id}>
                      <Link href={q.inspectionId && q.overall === 'fail' && canQuality ? `/quality/approvals/${q.inspectionId}` : `/batches/${q.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2 hover:text-primary">
                        <span className="min-w-0"><span className="block truncate text-sm font-semibold">{q.batchNo}</span><span className="block truncate text-xs text-muted-foreground">{q.product}</span></span>
                        <StatusPill tone={q.status === 'on_hold' ? 'warning' : 'info'}>{bat(q.status as never)}</StatusPill>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
