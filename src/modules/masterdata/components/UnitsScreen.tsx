'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, DataTable, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, IconButton, Input, NumberField, PageHeader, Select, TranslatableInput, toast, type DataColumn } from '@/components/ui';
import { cleanNames } from '@/components/ui/TranslatableInput';
import { useCan } from '@/modules/auth/client';
import type { Names } from '../lib/names';
import { issuesToErrors, unitCreateSchema, unitPatchSchema } from '../lib/schemas';
import { BASE_UNIT_OF, DIMENSIONS, type Dimension, type UnitRecord } from '../lib/types';
import { MasterdataTabs } from './MasterdataTabs';
import { createUnit, fetchUnits, mdKeys, patchUnit } from './md-client';
import { fieldErrorKey, useLocalName, useMdError } from './use-md';

function UnitDialog({ open, onOpenChange, unit, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; unit: UnitRecord | null; onSaved: (u: UnitRecord, created: boolean) => void }) {
  const t = useTranslations('units.form');
  const dim = useTranslations('units.dimensions');
  const c = useTranslations('common.actions');
  const mdError = useMdError();
  const [code, setCode] = useState('');
  const [names, setNames] = useState<Names>({ en: '' });
  const [dimension, setDimension] = useState<Dimension>('mass');
  const [factor, setFactor] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setCode(unit?.code ?? ''); setNames(unit ? { ...unit.names } : { en: '' }); setDimension(unit?.dimension ?? 'mass'); setFactor(unit?.factor ?? '');
    setErrors({}); setFormError(null);
  }, [open, unit]);

  const locked = unit?.isSystem ?? false;
  const isBase = unit !== null && unit.factor === null;
  const base = BASE_UNIT_OF[dimension];

  async function submit(event: FormEvent) {
    event.preventDefault();
    const cleaned = cleanNames(names) as Record<string, string>;
    const create = { code: code.trim(), names: cleaned, dimension, factor };
    const patch = unit ? { names: cleaned, ...(locked || isBase || factor === (unit.factor ?? '') ? {} : { factor }) } : null;
    const parsed = unit ? unitPatchSchema.safeParse(patch) : unitCreateSchema.safeParse(create);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const e of issuesToErrors(parsed.error)) next[e.field] ??= e.code;
      setErrors(next);
      return;
    }
    setErrors({}); setBusy(true);
    try {
      const saved = unit ? await patchUnit(unit.code, patch ?? {}) : await createUnit(create);
      onSaved(saved, !unit);
      onOpenChange(false);
    } catch (e) { setFormError(mdError(e)); } finally { setBusy(false); }
  }
  const err = (f: string) => fieldErrorKey(errors[f]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{unit ? t('editTitle') : t('createTitle')}</DialogTitle>
            <DialogDescription>{unit ? t('editDescription') : t('createDescription')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {formError ? <div role="alert" className="rounded-lg border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{formError}</div> : null}
            <FormField label={t('code')} hint={unit ? undefined : t('codeHint')} error={err('code')} required>
              <Input value={code} disabled={unit !== null} maxLength={16} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
            </FormField>
            <FormField label={t('names')} hint={t('namesHint')} error={err('names')} required>
              <TranslatableInput value={names} onChange={setNames} invalid={Boolean(errors.names)} />
            </FormField>
            <FormField label={t('dimension')} required>
              <Select value={dimension} disabled={unit !== null} onValueChange={(v) => setDimension(v as Dimension)} options={DIMENSIONS.map((d) => ({ value: d, label: dim(d) }))} />
            </FormField>
            {isBase ? <p className="text-sm text-muted-foreground">{t('baseUnitNote', { unit: unit?.code ?? base })}</p> : (
              <FormField label={t('factor')} hint={locked ? t('factorLocked') : t('factorHint', { base })} error={err('factor')} required>
                <NumberField value={factor} disabled={locked} onValueChange={setFactor} unit={base} decimals={12} />
              </FormField>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{c('cancel')}</Button>
            <Button type="submit" size="lg" loading={busy}>{unit ? c('saveChanges') : c('create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UnitsScreen() {
  const t = useTranslations('units');
  const dim = useTranslations('units.dimensions');
  const name = useLocalName();
  const qc = useQueryClient();
  const canManage = useCan('masterdata.manage');
  const [editing, setEditing] = useState<UnitRecord | null>(null);
  const [open, setOpen] = useState(false);
  const list = useQuery({ queryKey: mdKeys.units, queryFn: fetchUnits });

  const columns: DataColumn<UnitRecord>[] = [
    { id: 'code', header: t('columns.code'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => r.code, cell: (r) => <span className="font-mono text-sm font-semibold">{r.code}</span> },
    { id: 'name', header: t('columns.name'), sortable: true, accessor: (r) => name(r), cell: (r) => <span className="break-words font-medium">{name(r)}</span> },
    { id: 'dimension', header: t('columns.dimension'), sortable: true, accessor: (r) => r.dimension, cell: (r) => dim(r.dimension) },
    { id: 'conversion', header: t('columns.conversion'), accessor: (r) => r.factor ?? '', sortType: 'decimal', cell: (r) => (r.factor === null ? <span className="text-muted-foreground">{t('baseUnit')}</span> : <span>{t('conversion', { unit: r.code, factor: r.factor, base: BASE_UNIT_OF[r.dimension] })}</span>) },
    { id: 'system', header: t('columns.kind'), accessor: (r) => (r.isSystem ? 1 : 0), cell: (r) => (r.isSystem ? <Badge tone="primary">{t('builtIn')}</Badge> : <Badge>{t('custom')}</Badge>) },
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('page.title')}
        description={t('page.description')}
        actions={canManage ? <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus aria-hidden="true" className="size-5" />{t('page.new')}</Button> : undefined}
      />
      <MasterdataTabs />
      <DataTable
        label={t('page.tableLabel')}
        columns={columns}
        rows={list.data ?? []}
        getRowId={(r) => r.code}
        defaultSort={{ id: 'dimension', dir: 'asc' }}
        pageSize={50}
        loading={list.isLoading}
        error={list.isError ? t('page.loadError') : undefined}
        onRetry={() => void list.refetch()}
        layout="auto"
        rowActions={canManage ? (r) => <IconButton label={t('page.edit')} onClick={() => { setEditing(r); setOpen(true); }} icon={<Pencil aria-hidden="true" className="size-5" />} /> : undefined}
      />
      {canManage ? (
        <UnitDialog open={open} onOpenChange={setOpen} unit={editing}
          onSaved={(saved, created) => { void qc.invalidateQueries({ queryKey: mdKeys.all }); toast({ title: created ? t('toast.created', { name: name(saved) }) : t('toast.updated', { name: name(saved) }), tone: 'success' }); }} />
      ) : null}
    </div>
  );
}
