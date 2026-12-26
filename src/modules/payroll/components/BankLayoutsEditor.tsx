'use client';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, FormField, Input, Select, Switch } from '@/components/ui';
import { BANK_FIELDS, bankTemplates, DELIMITERS, type BankTemplate } from '../lib/bank';

const DELIMITER_KEYS: Record<(typeof DELIMITERS)[number], string> = { ',': 'comma', ';': 'semicolon', tab: 'tab', '|': 'pipe' };
type Column = BankTemplate['columns'][number];

const nextId = (list: BankTemplate[]) => {
  let n = list.length + 1;
  while (list.some((t) => t.id === `layout-${n}`)) n += 1;
  return `layout-${n}`;
};

/** The admin's columns of the bank upload file (setting `payroll.bank_templates`). */
export function BankLayoutsEditor({ value, onChange, disabled }: { value: BankTemplate[] | undefined; onChange: (v: BankTemplate[]) => void; disabled: boolean }) {
  const t = useTranslations('payroll');
  const list = Array.isArray(value) ? value : [];
  const patch = (i: number, p: Partial<BankTemplate>) => onChange(list.map((x, n) => (n === i ? { ...x, ...p } : x)));
  const addLayout = () => onChange([...list, {
    id: nextId(list), name: '', delimiter: ',', header: true, bom: true,
    columns: [
      { header: t('bank.accountNumber'), field: 'account_number' },
      { header: t('bank.fields.amount'), field: 'amount' },
    ],
  }]);

  return (
    <div className="flex flex-col gap-4">
      {list.map((layout, i) => {
        const columns = (next: Column[]) => patch(i, { columns: next });
        const column = (c: number, p: Partial<Column>) => columns(layout.columns.map((x, n) => (n === c ? { ...x, ...p } : x)));
        const move = (c: number, by: -1 | 1) => {
          const next = [...layout.columns];
          [next[c], next[c + by]] = [next[c + by]!, next[c]!];
          columns(next);
        };
        return (
          <fieldset key={layout.id} disabled={disabled} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label={t('bank.layoutName')}><Input value={layout.name} maxLength={60} onChange={(e) => patch(i, { name: e.target.value })} /></FormField>
              <FormField label={t('bank.delimiter')}>
                <Select value={layout.delimiter} disabled={disabled} onValueChange={(v) => patch(i, { delimiter: v as BankTemplate['delimiter'] })}
                  options={DELIMITERS.map((d) => ({ value: d, label: t(`bank.delimiters.${DELIMITER_KEYS[d]}`) }))} />
              </FormField>
            </div>
            <Switch label={t('bank.headerRow')} checked={layout.header} disabled={disabled} onCheckedChange={(header) => patch(i, { header })} />
            <Switch label={t('bank.bom')} checked={layout.bom} disabled={disabled} onCheckedChange={(bom) => patch(i, { bom })} />
            <ol className="flex flex-col gap-3">
              {layout.columns.map((col, c) => (
                <li key={c} className="grid items-end gap-2 rounded-md border border-border p-2 sm:grid-cols-[1fr_1fr_auto]">
                  <FormField label={t('bank.columnTitle')}><Input value={col.header} maxLength={60} onChange={(e) => column(c, { header: e.target.value })} /></FormField>
                  <FormField label={t('bank.field')}>
                    <Select value={col.field} disabled={disabled} onValueChange={(v) => column(c, { field: v as Column['field'] })}
                      options={BANK_FIELDS.map((x) => ({ value: x, label: t(`bank.fields.${x}`) }))} />
                  </FormField>
                  <div className="flex gap-1">
                    <Button variant="outline" aria-label={t('bank.moveUp')} disabled={disabled || c === 0} onClick={() => move(c, -1)}><ArrowUp aria-hidden className="size-4" /></Button>
                    <Button variant="outline" aria-label={t('bank.moveDown')} disabled={disabled || c === layout.columns.length - 1} onClick={() => move(c, 1)}><ArrowDown aria-hidden className="size-4" /></Button>
                    <Button variant="outline" aria-label={t('bank.removeColumn')} disabled={disabled || layout.columns.length === 1}
                      onClick={() => columns(layout.columns.filter((_, n) => n !== c))}><Trash2 aria-hidden className="size-4" /></Button>
                  </div>
                  {col.field === 'constant' ? (
                    <FormField label={t('bank.fixedText')} className="sm:col-span-3"><Input value={col.value ?? ''} maxLength={100} onChange={(e) => column(c, { value: e.target.value })} /></FormField>
                  ) : null}
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={disabled || layout.columns.length >= 30} onClick={() => columns([...layout.columns, { header: '', field: 'employee_name' }])}>
                <Plus aria-hidden className="size-4" />{t('bank.addColumn')}
              </Button>
              <Button variant="ghost" disabled={disabled || list.length === 1} onClick={() => onChange(list.filter((_, n) => n !== i))}>{t('bank.removeLayout')}</Button>
            </div>
          </fieldset>
        );
      })}
      {bankTemplates.safeParse(list).success ? null : <p role="alert" className="text-sm text-danger">{t('bank.required')}</p>}
      <Button variant="outline" className="self-start" disabled={disabled || list.length >= 10} onClick={addLayout}><Plus aria-hidden className="size-4" />{t('bank.addLayout')}</Button>
    </div>
  );
}
