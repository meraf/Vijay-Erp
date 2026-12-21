import { getFormatter, getTranslations } from 'next-intl/server';
import { StatusPill } from '@/components/ui';

export interface TodayWidgetData { onSite: number; vehiclesIn: number; vehiclesOut: number; boughtKg: string; soldKg: string }

/** Dashboard card: how many vehicles are on the scale site and what moved today. Server-rendered. */
export async function TodayWidget({ data }: { data: TodayWidgetData }) {
  const [t, format] = await Promise.all([getTranslations('dashboard.weighbridge'), getFormatter()]);
  const tons = (kg: string) => `${format.number(Number(kg) / 1000, { maximumFractionDigits: 1 })} t`;
  if (data.vehiclesIn + data.vehiclesOut + data.onSite === 0) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  const row = (label: string, value: string) => (
    <li className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="text-muted-foreground">{label}</span><span className="font-semibold tabular-nums">{value}</span></li>
  );
  return (
    <div className="flex flex-col gap-2">
      <StatusPill tone={data.onSite > 0 ? 'brand' : 'neutral'} className="self-start">{t('onSite')}: {data.onSite}</StatusPill>
      <ul className="flex flex-col divide-y divide-border">
        {row(t('arrived'), String(data.vehiclesIn))}
        {row(t('departed'), String(data.vehiclesOut))}
        {row(t('bought'), tons(data.boughtKg))}
        {row(t('sold'), tons(data.soldKg))}
      </ul>
    </div>
  );
}
