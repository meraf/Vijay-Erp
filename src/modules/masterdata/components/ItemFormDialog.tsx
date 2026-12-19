'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button, Checkbox, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, NumberField, SegmentedControl, Select, Switch, Textarea, TranslatableInput } from '@/components/ui';
import { OfflineError, useOfflineMutation } from '@/modules/offline/client';
import { itemCreateSchema, itemPatchSchema, issuesToErrors } from '../lib/schemas';
import { DEFAULT_BASE_UNIT, dimensionOfUnit, emptyItemForm, itemPatch, itemPayload, itemToForm, specFieldsFor, unitsOfDimension, type ItemForm } from '../lib/screen-logic';
import { ITEM_TYPES, type CategoryRecord, type ItemRecord, type ItemType, type UnitRecord } from '../lib/types';
import { fieldErrorKey, useLocalName, useMdError } from './use-md';
import { patchItem } from './md-client';

const NONE = '__none';

/** Create or edit an item. Spec fields follow the type; allowed units are limited to the base unit's dimension. */
export function ItemFormDialog({ open, onOpenChange, item, defaultType, categories, units, onSaved, onQueued }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: ItemRecord | null;
  defaultType: ItemType;
  categories: readonly CategoryRecord[];
  units: readonly UnitRecord[];
  onSaved: (saved: ItemRecord, created: boolean) => void;
  /** A new item that could not be sent yet was kept on this device and will be delivered once, when the connection returns. */
  onQueued?: (code: string) => void;
}) {
  const t = useTranslations('items.form');
  const ty = useTranslations('masterdata.itemTypes');
  const c = useTranslations('common.actions');
  const tr = useTranslations();
  const name = useLocalName();
  const mdError = useMdError();
  const [form, setForm] = useState<ItemForm>(emptyItemForm(defaultType));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // New items go through the device queue: online they are sent at once, offline they wait and are delivered exactly once.
  const create = useOfflineMutation<ReturnType<typeof itemPayload>>({
    request: (body) => ({ route: '/api/masterdata/items', method: 'POST', body, orderKey: 'masterdata:items', label: `${t('createTitle')}: ${body.code}` }),
  });
  const queueError = (error: unknown): string => {
    if (error instanceof OfflineError) {
      for (const key of [`masterdata.errors.${error.code}`, `offline.errors.${error.code}`, `errors.${error.code}`]) {
        if (tr.has(key as never)) return tr(key as never, error.params as never);
      }
    }
    return mdError(error);
  };

  useEffect(() => {
    if (!open) return;
    setForm(item ? itemToForm(item) : emptyItemForm(defaultType));
    setErrors({});
    setFormError(null);
  }, [open, item, defaultType]);

  const set = <K extends keyof ItemForm>(key: K, value: ItemForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const spec = specFieldsFor(form.type);
  const dimension = dimensionOfUnit(units, form.baseUnit);
  const unitOptions = useMemo(() => units.map((u) => ({ value: u.code, label: `${name(u)} (${u.code})` })), [units, name]);
  const allowedChoices = useMemo(() => unitsOfDimension(units, dimension), [units, dimension]);
  const categoryOptions = useMemo(() => [{ value: NONE, label: t('noCategory') }, ...categories.filter((cat) => cat.isActive || cat.id === form.categoryId).map((cat) => ({ value: cat.id, label: name(cat) }))], [categories, form.categoryId, name, t]);

  const changeType = (type: string) => {
    const next = type as ItemType;
    setForm((f) => item ? { ...f, type: next } : { ...f, type: next, baseUnit: DEFAULT_BASE_UNIT[next], allowedUnits: [DEFAULT_BASE_UNIT[next]], batchTracked: next === 'finished_product' });
  };
  const changeBase = (code: string) => setForm((f) => {
    const dim = dimensionOfUnit(units, code);
    const kept = f.allowedUnits.filter((u) => dimensionOfUnit(units, u) === dim);
    return { ...f, baseUnit: code, allowedUnits: Array.from(new Set([code, ...kept])) };
  });
  const toggleAllowed = (code: string, on: boolean) => set('allowedUnits', on ? Array.from(new Set([...form.allowedUnits, code])) : form.allowedUnits.filter((u) => u !== code));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const payload = itemPayload(form);
    const patch = item ? itemPatch(item, form) : null;
    const parsed = item ? itemPatchSchema.safeParse(patch) : itemCreateSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const e of issuesToErrors(parsed.error)) next[e.field] ??= e.code;
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      if (item) {
        onSaved(await patchItem(item.id, patch ?? {}), false);
      } else {
        const result = await create.mutateAsync(payload);
        if (result.status === 'sent' && result.data) onSaved(result.data as ItemRecord, true);
        else onQueued?.(payload.code);
      }
      onOpenChange(false);
    } catch (error) {
      setFormError(queueError(error));
    } finally {
      setBusy(false);
    }
  }

  const err = (field: string) => fieldErrorKey(errors[field]);
  const nothingChanged = item !== null && Object.keys(itemPatch(item, form)).length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{item ? t('editTitle') : t('createTitle')}</DialogTitle>
            <DialogDescription>{item ? t('editDescription') : t('createDescription')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {formError ? <div role="alert" className="rounded-lg border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{formError}</div> : null}
            <FormField label={t('type')} required>
              <SegmentedControl size="md" value={form.type} onValueChange={changeType} aria-label={t('type')} options={ITEM_TYPES.map((v) => ({ value: v, label: ty(v) }))} />
            </FormField>
            <FormField label={t('code')} hint={item ? t('codeLocked') : t('codeHint')} error={err('code')} required>
              <Input value={form.code} disabled={item !== null} maxLength={40} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => set('code', e.target.value)} />
            </FormField>
            <FormField label={t('names')} hint={t('namesHint')} error={err('names')} required>
              <TranslatableInput value={form.names} onChange={(v) => set('names', v)} invalid={Boolean(errors.names)} />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('category')} error={err('categoryId')} showOptional>
                <Select value={form.categoryId || NONE} onValueChange={(v) => set('categoryId', v === NONE ? '' : v)} options={categoryOptions} />
              </FormField>
              <FormField label={t('baseUnit')} hint={t('baseUnitHint')} error={err('baseUnit')} required>
                <Select value={form.baseUnit} onValueChange={changeBase} options={unitOptions} />
              </FormField>
            </div>
            <FormField label={t('allowedUnits')} hint={t('allowedUnitsHint')} error={err('allowedUnits')}>
              <div className="grid gap-x-4 sm:grid-cols-2">
                {allowedChoices.map((u) => (
                  <Checkbox key={u.code} label={`${name(u)} (${u.code})`} checked={form.allowedUnits.includes(u.code)} disabled={u.code === form.baseUnit} onCheckedChange={(on) => toggleAllowed(u.code, on)} />
                ))}
              </div>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('minStock')} hint={t('minStockHint')} error={err('minStock')} showOptional>
                <NumberField value={form.minStock} onValueChange={(v) => set('minStock', v)} unit={form.baseUnit} decimals={3} />
              </FormField>
              {spec.grade ? (
                <FormField label={t('grade')} error={err('grade')} showOptional>
                  <Input value={form.grade} maxLength={40} onChange={(e) => set('grade', e.target.value)} />
                </FormField>
              ) : null}
              {spec.scrapGrade ? (
                <FormField label={t('scrapGrade')} error={err('scrapGrade')} showOptional>
                  <Input value={form.scrapGrade} maxLength={40} onChange={(e) => set('scrapGrade', e.target.value)} />
                </FormField>
              ) : null}
            </div>
            {spec.rebar ? (
              <fieldset className="flex flex-col gap-4 rounded-lg border border-border p-4">
                <legend className="px-2 text-sm font-semibold">{t('rebarSpecs')}</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label={t('diameterMm')} error={err('diameterMm')} showOptional>
                    <NumberField value={form.diameterMm} onValueChange={(v) => set('diameterMm', v)} unit="mm" decimals={3} />
                  </FormField>
                  <FormField label={t('kgPerMetre')} hint={t('kgPerMetreHint')} error={err('kgPerMetre')} showOptional>
                    <NumberField value={form.kgPerMetre} onValueChange={(v) => set('kgPerMetre', v)} unit="kg/m" decimals={6} />
                  </FormField>
                  <FormField label={t('kgPerPiece')} error={err('kgPerPiece')} showOptional>
                    <NumberField value={form.kgPerPiece} onValueChange={(v) => set('kgPerPiece', v)} unit="kg" decimals={6} />
                  </FormField>
                  <FormField label={t('standardLengthM')} error={err('standardLengthM')} showOptional>
                    <NumberField value={form.standardLengthM} onValueChange={(v) => set('standardLengthM', v)} unit="m" decimals={3} />
                  </FormField>
                  <FormField label={t('bundlePieces')} error={err('bundlePieces')} showOptional>
                    <NumberField value={form.bundlePieces} onValueChange={(v) => set('bundlePieces', v)} unit="pcs" decimals={0} />
                  </FormField>
                </div>
              </fieldset>
            ) : null}
            <Switch label={t('batchTracked')} description={t('batchTrackedHint')} checked={form.batchTracked} onCheckedChange={(v) => set('batchTracked', v)} />
            <FormField label={t('notes')} error={err('notes')} showOptional>
              <Textarea value={form.notes} rows={3} maxLength={2000} onChange={(e) => set('notes', e.target.value)} />
            </FormField>
            <p className="sr-only" aria-live="polite">{Object.keys(errors).length ? tr('masterdata.common.fixErrors') : ''}</p>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{c('cancel')}</Button>
            <Button type="submit" size="lg" loading={busy} disabled={nothingChanged}>{item ? c('saveChanges') : c('create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
