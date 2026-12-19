'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, IconButton, Input, TranslatableInput } from '@/components/ui';
import type { Names } from '@/modules/masterdata/lib/names';

export interface ShiftValue { key: string; names: Names; start: string; end: string }
const MAX_SHIFTS = 8;

/** Shift list: code, name in four languages, start and end time. 00:00-00:00 means a single all-day shift. */
export function ShiftsEditor({ value, onChange, disabled }: { value: ShiftValue[]; onChange: (v: ShiftValue[]) => void; disabled?: boolean }) {
  const t = useTranslations('settings.editors.shifts');
  const patch = (i: number, part: Partial<ShiftValue>) => onChange(value.map((s, n) => (n === i ? { ...s, ...part } : s)));
  const nextKey = () => {
    const used = new Set(value.map((s) => s.key));
    return [...'ABCDEFGH'].find((k) => !used.has(k)) ?? String(value.length + 1);
  };
  return (
    <div className="flex flex-col gap-3">
      {value.map((shift, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3">
          <div className="flex items-end gap-2">
            <label className="flex w-24 flex-col gap-1 text-sm font-medium">
              {t('key')}
              <Input value={shift.key} maxLength={4} disabled={disabled} onChange={(e) => patch(i, { key: e.target.value.toUpperCase() })} />
            </label>
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium">
              {t('start')}
              <Input type="time" value={shift.start} disabled={disabled} onChange={(e) => patch(i, { start: e.target.value })} />
            </label>
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium">
              {t('end')}
              <Input type="time" value={shift.end} disabled={disabled} onChange={(e) => patch(i, { end: e.target.value })} />
            </label>
            <IconButton label={t('remove')} icon={<Trash2 aria-hidden className="size-5" />} disabled={disabled || value.length <= 1} onClick={() => onChange(value.filter((_, n) => n !== i))} />
          </div>
          <div className="text-sm font-medium">{t('name')}</div>
          <TranslatableInput value={shift.names} disabled={disabled} onChange={(names) => patch(i, { names })} />
        </div>
      ))}
      <p className="text-sm text-muted-foreground">{t('hint')}</p>
      <div>
        <Button variant="outline" disabled={disabled || value.length >= MAX_SHIFTS} onClick={() => onChange([...value, { key: nextKey(), names: {}, start: '08:00', end: '16:00' }])}>
          <Plus aria-hidden className="size-5" />
          {t('add')}
        </Button>
      </div>
    </div>
  );
}
