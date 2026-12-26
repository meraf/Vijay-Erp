'use client';

import { useTranslations } from 'next-intl';
import { Input, NumberField, Select, Switch, TranslatableInput } from '@/components/ui';
import type { Names } from '@/modules/masterdata/lib/names';
import type { BankTemplate } from '@/modules/payroll/lib/bank';
import { BankLayoutsEditor } from '@/modules/payroll/components/BankLayoutsEditor';
import type { SettingMeta } from '../lib/registry';
import { BlockCloseEditor, JsonEditor, LabelSizeEditor } from './SimpleEditors';
import { CustomFieldsEditor, type CustomFieldsValue } from './CustomFieldsEditor';
import { ShiftsEditor, type ShiftValue } from './ShiftsEditor';

/** Decimal places and unit of settings stored as numbers or decimal text. */
const DECIMALS: Readonly<Record<string, number>> = { 'weighbridge.plate_threshold': 2, 'print.margin_mm': 1 };
const KG_KEYS = new Set(['weighbridge.allocation_tolerance_kg', 'weighbridge.min_weight_kg', 'weighbridge.max_weight_kg']);
const UNITS: Readonly<Record<string, string>> = { 'print.margin_mm': 'mm', 'auth.session_idle_hours': 'h', 'auth.lockout_minutes': 'min' };
const UPPERCASE_KEYS = new Set(['localization.currency_code']);

export interface SettingControlProps { meta: SettingMeta; value: unknown; onChange: (value: unknown) => void; disabled: boolean; invalid: boolean; id: string }

/** One control per setting kind; keys with a purpose-built editor (shifts, label size, close rules) use it. */
export function SettingControl({ meta, value, onChange, disabled, invalid, id }: SettingControlProps) {
  const t = useTranslations();
  const label = t(meta.labelKey as never);
  switch (meta.key) {
    case 'payroll.bank_templates': return <BankLayoutsEditor value={value as BankTemplate[]} onChange={onChange} disabled={disabled} />;
    case 'batches.shifts': return <ShiftsEditor value={value as ShiftValue[]} onChange={onChange} disabled={disabled} />;
    case 'batches.label': return <LabelSizeEditor value={value as { widthMm: number; heightMm: number }} onChange={onChange} disabled={disabled} />;
    case 'batches.custom_fields': return <CustomFieldsEditor value={(value ?? {}) as CustomFieldsValue} onChange={onChange} disabled={disabled} />;
    case 'weighbridge.block_close': return <BlockCloseEditor value={value as never} onChange={onChange} disabled={disabled} />;
    default:
  }
  switch (meta.kind) {
    case 'boolean':
      return <Switch id={id} label={label} checked={value === true} disabled={disabled} invalid={invalid} onCheckedChange={onChange} />;
    case 'select': {
      const numeric = typeof meta.default === 'number';
      return (
        <Select id={id} aria-label={label} value={String(value)} disabled={disabled} invalid={invalid}
          options={(meta.options ?? []).map((o) => ({ value: o.value, label: t(o.labelKey as never) }))}
          onValueChange={(v) => onChange(numeric ? Number(v) : v)} />
      );
    }
    case 'number': {
      const decimals = DECIMALS[meta.key] ?? 0;
      return <NumberField id={id} value={value === undefined || value === null ? '' : String(value)} decimals={decimals} unit={UNITS[meta.key]} disabled={disabled} invalid={invalid}
        onValueChange={(v) => onChange(v === '' ? Number.NaN : Number(v))} />;
    }
    case 'translatable':
      return <TranslatableInput id={id} value={(value ?? {}) as Names} disabled={disabled} invalid={invalid} onChange={onChange} />;
    case 'text':
      return KG_KEYS.has(meta.key)
        ? <NumberField id={id} value={String(value ?? '')} decimals={3} unit="kg" disabled={disabled} invalid={invalid} onValueChange={onChange} />
        : <Input id={id} dir="ltr" value={String(value ?? '')} disabled={disabled} aria-invalid={invalid}
            onChange={(e) => onChange(UPPERCASE_KEYS.has(meta.key) ? e.target.value.toUpperCase() : e.target.value)} />;
    default:
      return <JsonEditor value={value} onChange={onChange} disabled={disabled} invalid={invalid} />;
  }
}

/** Boolean settings carry their label inside the switch, so the row must not repeat it. */
export const showsOwnLabel = (meta: SettingMeta): boolean => meta.kind === 'boolean' && !['batches.shifts', 'batches.label', 'weighbridge.block_close'].includes(meta.key);
