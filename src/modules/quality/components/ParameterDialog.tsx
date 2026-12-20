'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, NumberField, Select, TranslatableInput, cleanNames, toast } from '@/components/ui';
import type { Names } from '@/modules/masterdata/lib/names';
import { formulaProblem, keyValid, suggestKey } from '../lib/screen-logic';
import { PARAM_GROUPS, VALUE_TYPES, type ParameterRow, type ParamGroup, type ValueType } from '../lib/types';
import { patchParameter, postParameter, qcKeys } from './qc-client';
import { fe, useQcError } from './use-qc';

/** Creates or edits a library parameter. Key and value type are fixed once created. Computed parameters get a live formula check. */
export function ParameterDialog({ open, onOpenChange, parameter, all }: { open: boolean; onOpenChange: (open: boolean) => void; parameter?: ParameterRow; all: readonly ParameterRow[] }) {
  const t = useTranslations('qc.parameters');
  const tg = useTranslations('quality.group');
  const tv = useTranslations('quality.valueType');
  const qc = useQueryClient();
  const err = useQcError();
  const editing = Boolean(parameter);
  const [key, setKey] = useState(parameter?.key ?? '');
  const [keyTouched, setKeyTouched] = useState(false);
  const [names, setNames] = useState<Names>(parameter?.names ?? { en: '' });
  const [group, setGroup] = useState<ParamGroup>(parameter?.group ?? 'chemical');
  const [valueType, setValueType] = useState<ValueType>(parameter?.valueType ?? 'numeric');
  const [unit, setUnit] = useState(parameter?.unit ?? '');
  const [decimals, setDecimals] = useState(String(parameter?.decimals ?? 2));
  const [formula, setFormula] = useState(parameter?.formula ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  const keys = all.filter((p) => p.id !== parameter?.id && p.valueType !== 'computed').map((p) => p.key);
  const formulaCode = valueType === 'computed' ? formulaProblem(formula, keys) : null;
  const errors = {
    key: !editing && !keyValid(key) ? 'key_invalid' : !editing && all.some((p) => p.key === key) ? 'key_taken' : null,
    name: names.en?.trim() ? null : 'name_required',
    formula: formulaCode,
  };

  const save = useMutation({
    mutationFn: () => {
      const body = { names: cleanNames(names), group, unit: unit.trim() || null, decimals: Number(decimals), formula: valueType === 'computed' ? formula.trim() : null };
      return editing ? patchParameter(parameter!.id, body) : postParameter({ ...body, key, valueType });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: qcKeys.all }); toast({ title: t(editing ? 'saved' : 'created'), tone: 'success' }); onOpenChange(false); },
    onError: (e) => setFormError(err.text(e)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setFormError(null);
    if (errors.key || errors.name || errors.formula) return;
    save.mutate();
  }
  const show = (code: string | null) => (tried ? fe(code) : undefined);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <form onSubmit={submit} noValidate>
          <DialogHeader><DialogTitle>{t(editing ? 'editTitle' : 'newTitle')}</DialogTitle><DialogDescription>{t('description')}</DialogDescription></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <FormField label={t('names')} required error={show(errors.name)}><TranslatableInput value={names} invalid={tried && Boolean(errors.name)} onChange={(v) => { setNames(v); if (!editing && !keyTouched) setKey(suggestKey(v.en ?? '')); }} /></FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('key')} hint={t('keyHint')} required error={show(errors.key)}>
                <Input value={key} disabled={editing} maxLength={40} className="min-h-11 font-mono" invalid={tried && Boolean(errors.key)} onChange={(e) => { setKey(e.target.value.toLowerCase()); setKeyTouched(true); }} />
              </FormField>
              <FormField label={t('group')}>
                <Select value={group} onValueChange={(v) => setGroup(v as ParamGroup)} aria-label={t('group')} options={PARAM_GROUPS.map((g) => ({ value: g, label: tg(g) }))} />
              </FormField>
              <FormField label={t('valueType')} hint={editing ? t('typeLocked') : undefined}>
                <Select value={valueType} disabled={editing} onValueChange={(v) => setValueType(v as ValueType)} aria-label={t('valueType')} options={VALUE_TYPES.map((v) => ({ value: v, label: tv(v) }))} />
              </FormField>
              <FormField label={t('unit')}><Input value={unit} maxLength={20} className="min-h-11" onChange={(e) => setUnit(e.target.value)} /></FormField>
              {valueType === 'numeric' || valueType === 'computed' ? (
                <FormField label={t('decimals')}><NumberField value={decimals} decimals={0} onValueChange={(v) => setDecimals(v === '' ? '0' : String(Math.min(6, Math.max(0, Number(v)))))} className="min-h-11" /></FormField>
              ) : null}
            </div>
            {valueType === 'computed' ? (
              <FormField label={t('formula')} hint={t('formulaHint')} required error={show(errors.formula)}>
                <Input value={formula} maxLength={500} className="min-h-11 font-mono" invalid={tried && Boolean(errors.formula)} onChange={(e) => setFormula(e.target.value)} />
                <p role="status" className={`mt-1 text-sm ${formula.trim() ? (errors.formula ? 'text-danger' : 'text-success') : 'text-muted-foreground'}`}>
                  {formula.trim() ? (errors.formula ? t('formulaBad') : t('formulaOk')) : t('formulaEmpty')}
                </p>
                <p className="mt-1 break-words text-sm text-muted-foreground">{t('formulaKeys', { keys: keys.join(', ') || '-' })}</p>
              </FormField>
            ) : null}
            {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
            <Button type="submit" size="lg" loading={save.isPending}>{t('save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
