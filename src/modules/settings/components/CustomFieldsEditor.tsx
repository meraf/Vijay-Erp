'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, IconButton, Input, Select, Switch, TranslatableInput } from '@/components/ui';
import type { Names } from '@/modules/masterdata/lib/names';
import { ItemPicker, useItems } from '@/modules/inventory/components/pickers';
import { useInvName } from '@/modules/inventory/components/use-inv';

export interface CustomFieldValue { key: string; type: 'text' | 'number' | 'date'; names: Names; required: boolean }
export type CustomFieldsValue = Record<string, CustomFieldValue[]>;
const MAX_FIELDS = 12;
const FINISHED = ['finished_product'] as const;

/** Extra batch fields per finished product: code, type, name in four languages, required or not. */
export function CustomFieldsEditor({ value, onChange, disabled }: { value: CustomFieldsValue; onChange: (v: CustomFieldsValue) => void; disabled?: boolean }) {
  const t = useTranslations('settings.editors.customFields');
  const name = useInvName();
  const { items } = useItems(FINISHED);
  const productIds = Object.keys(value);
  const free = items.filter((i) => !(i.id in value));
  const setFields = (productId: string, fields: CustomFieldValue[]) => onChange({ ...value, [productId]: fields });
  const drop = (productId: string) => onChange(Object.fromEntries(Object.entries(value).filter(([k]) => k !== productId)));
  const nextKey = (fields: CustomFieldValue[]) => {
    let n = fields.length + 1;
    while (fields.some((f) => f.key === `field_${n}`)) n += 1;
    return `field_${n}`;
  };
  return (
    <div className="flex flex-col gap-4">
      {productIds.length === 0 ? <p className="text-sm text-muted-foreground">{t('empty')}</p> : null}
      {productIds.map((productId) => {
        const product = items.find((i) => i.id === productId);
        const fields = value[productId] ?? [];
        const patch = (i: number, part: Partial<CustomFieldValue>) => setFields(productId, fields.map((f, n) => (n === i ? { ...f, ...part } : f)));
        return (
          <section key={productId} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3" aria-label={product ? `${product.code}` : productId}>
            <div className="flex items-center justify-between gap-2">
              <h4 className="min-w-0 break-words font-semibold">{product ? `${product.code} · ${name(product)}` : t('unknownProduct')}</h4>
              <IconButton label={t('removeProduct')} icon={<Trash2 aria-hidden className="size-5" />} disabled={disabled} onClick={() => drop(productId)} />
            </div>
            {fields.map((field, i) => (
              <div key={i} className="flex flex-col gap-3 rounded-md border border-border p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex min-w-32 flex-1 flex-col gap-1 text-sm font-medium">
                    {t('key')}
                    <Input dir="ltr" value={field.key} maxLength={30} disabled={disabled} onChange={(e) => patch(i, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} />
                  </label>
                  <label className="flex min-w-32 flex-1 flex-col gap-1 text-sm font-medium">
                    {t('type')}
                    <Select
                      value={field.type} disabled={disabled} aria-label={t('type')}
                      options={(['text', 'number', 'date'] as const).map((v) => ({ value: v, label: t(`types.${v}`) }))}
                      onValueChange={(v) => patch(i, { type: v as CustomFieldValue['type'] })}
                    />
                  </label>
                  <IconButton label={t('removeField')} icon={<Trash2 aria-hidden className="size-5" />} disabled={disabled} onClick={() => setFields(productId, fields.filter((_, n) => n !== i))} />
                </div>
                <div className="text-sm font-medium">{t('name')}</div>
                <TranslatableInput value={field.names} disabled={disabled} onChange={(names) => patch(i, { names })} />
                <Switch label={t('required')} checked={field.required} disabled={disabled} onCheckedChange={(required) => patch(i, { required })} />
              </div>
            ))}
            <div>
              <Button variant="outline" disabled={disabled || fields.length >= MAX_FIELDS} onClick={() => setFields(productId, [...fields, { key: nextKey(fields), type: 'text', names: {}, required: false }])}>
                <Plus aria-hidden className="size-5" />
                {t('addField')}
              </Button>
            </div>
          </section>
        );
      })}
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t('addProduct')}</span>
        <ItemPicker value="" items={free} disabled={disabled || free.length === 0} onChange={(item) => { if (item) setFields(item.id, []); }} />
      </div>
      <p className="text-sm text-muted-foreground">{t('hint')}</p>
    </div>
  );
}
