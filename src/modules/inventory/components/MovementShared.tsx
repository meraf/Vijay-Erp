'use client';

import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, Card, CardContent, NumberField, Select } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { SaveStateBadge } from '@/modules/offline/client';
import type { PickerItem } from './pickers';
import type { PostResult } from './inv-client';
import { useInvName } from './use-inv';

export type Outcome = { status: 'sent'; id: string; data: PostResult } | { status: 'queued'; id: string };

/** Quantity with its unit: the unit list is the item's allowed units; the first is the base unit. */
export function QuantityUnitField({ id, value, unit, onValue, onUnit, item, invalid, disabled, baseOnly, label }: {
  id?: string; value: string; unit: string; onValue: (v: string) => void; onUnit: (u: string) => void; item: PickerItem | null; invalid?: boolean; disabled?: boolean; baseOnly?: boolean; label: string;
}) {
  const units = item ? (baseOnly ? [item.baseUnit] : Array.from(new Set([item.baseUnit, ...item.allowedUnits]))) : [];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
      <NumberField id={id} value={value} onValueChange={onValue} decimals={3} invalid={invalid} disabled={disabled} aria-label={label} className="min-h-11" />
      <Select value={unit || item?.baseUnit || ''} onValueChange={onUnit} disabled={disabled || !item || units.length < 2} aria-label={label} options={units.map((u) => ({ value: u, label: u }))} />
    </div>
  );
}

/** Shown after a save. While the record is only on this device the number is "Pending": the server allocates it on delivery. */
export function PostedPanel({ outcome, onAgain }: { outcome: Outcome; onAgain: () => void }) {
  const t = useTranslations('inv.posted');
  const tw = useTranslations();
  const name = useInvName();
  const sent = outcome.status === 'sent' ? outcome.data : null;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex items-start gap-3">
          {sent ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-7 shrink-0 text-success" /> : <Clock aria-hidden="true" className="mt-0.5 size-7 shrink-0 text-warning" />}
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">{sent ? t('savedTitle') : t('queuedTitle')}</h2>
            <p className="text-sm text-muted-foreground">{sent ? t('savedBody') : t('queuedBody')}</p>
          </div>
        </div>
        <ul className="flex flex-col gap-2">
          {sent ? sent.movements.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
              <Link href={`/inventory/movements/${m.id}`} className="min-h-11 content-center font-mono font-semibold underline-offset-4 hover:underline">{m.number}</Link>
              <span className="text-sm">{m.itemCode} · {name({ names: m.itemNames })} · {m.direction === 1 ? '+' : '−'}{m.qtyBase} {m.baseUnit}</span>
            </li>
          )) : (
            <li className="rounded-lg border border-dashed border-border p-3 text-sm"><span className="font-semibold">{t('pendingNumber')}</span> · {t('pendingHint')}</li>
          )}
        </ul>
        {sent?.warnings.length ? (
          <ul className="flex flex-col gap-1" aria-label={t('warnings')}>
            {sent.warnings.map((w, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-foreground"><AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />{tw.has(`inventory.warnings.${w.code}` as never) ? tw(`inventory.warnings.${w.code}` as never, (w.params ?? {}) as never) : w.code}</li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <SaveStateBadge recordId={outcome.id} savedAt={sent ? Date.now() : null} />
          <Button size="lg" onClick={onAgain}>{t('another')}</Button>
          <Button size="lg" variant="outline" asChild><Link href="/inventory/stock">{t('toStock')}</Link></Button>
        </div>
      </CardContent>
    </Card>
  );
}
