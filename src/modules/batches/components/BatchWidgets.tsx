import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { HeldBatch, TodayOutput } from '../server/dashboard';

export interface TodayOutputData { today: TodayOutput; canOpen: boolean }
export interface HeldBatchesData { total: number; batches: (Omit<HeldBatch, 'since'> & { since: string })[] }

const tonnes = (kg: string): string => (Number(kg) / 1000).toFixed(3);

/** Dashboard card: output recorded today (plant date). Server-rendered. */
export function TodayOutputWidget({ data }: { data: TodayOutputData }) {
  const t = useTranslations('bat.dashboard');
  const { today } = data;
  if (today.batches === 0) return <p className="text-muted-foreground">{t('noOutput')}</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-3xl font-semibold tabular-nums">{tonnes(today.weightKg)} <span className="text-base font-normal text-muted-foreground">{t('tonnes')}</span></p>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div><dt className="text-muted-foreground">{t('batches')}</dt><dd className="font-semibold tabular-nums">{today.batches}</dd></div>
        <div><dt className="text-muted-foreground">{t('bundles')}</dt><dd className="font-semibold tabular-nums">{today.bundles}</dd></div>
        <div><dt className="text-muted-foreground">{t('pieces')}</dt><dd className="font-semibold tabular-nums">{today.pieces}</dd></div>
      </dl>
      {data.canOpen ? <Link href="/batches" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">{t('open')}</Link> : null}
    </div>
  );
}

/** Dashboard card: batches on hold, newest first. */
export function HeldBatchesWidget({ data }: { data: HeldBatchesData }) {
  const t = useTranslations('bat.dashboard');
  const locale = useLocale();
  if (data.total === 0) return <p className="text-muted-foreground">{t('noneHeld')}</p>;
  const fmt = new Intl.DateTimeFormat(locale === 'om' ? 'en' : locale, { dateStyle: 'medium', timeStyle: 'short' });
  const hidden = data.total - data.batches.length;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y divide-border">
        {data.batches.map((b) => (
          <li key={b.id}>
            <Link href={`/batches/${b.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2">
              <span className="min-w-0 break-words"><span className="font-semibold">{b.batchNo}</span> <span className="text-sm text-muted-foreground">{b.productCode}</span></span>
              <span className="shrink-0 text-end text-sm text-muted-foreground">{t('since', { when: fmt.format(new Date(b.since)) })}</span>
            </Link>
          </li>
        ))}
      </ul>
      {hidden > 0 ? <p className="text-sm text-muted-foreground">{t('more', { n: hidden })}</p> : null}
    </div>
  );
}
