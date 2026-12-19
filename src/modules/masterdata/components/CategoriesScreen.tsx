'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Power } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, DataTable, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, IconButton, PageHeader, StatusPill, TranslatableInput, toast, useConfirm, type DataColumn } from '@/components/ui';
import { cleanNames } from '@/components/ui/TranslatableInput';
import { useCan } from '@/modules/auth/client';
import { categorySchema, issuesToErrors } from '../lib/schemas';
import type { Names } from '../lib/names';
import type { CategoryRecord } from '../lib/types';
import { MasterdataTabs } from './MasterdataTabs';
import { createCategory, fetchCategories, mdKeys, patchCategory, setCategoryActive } from './md-client';
import { fieldErrorKey, useLocalName, useMdError } from './use-md';

function CategoryDialog({ open, onOpenChange, category, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; category: CategoryRecord | null; onSaved: (c: CategoryRecord, created: boolean) => void }) {
  const t = useTranslations('masterdata.categories.form');
  const c = useTranslations('common.actions');
  const mdError = useMdError();
  const [names, setNames] = useState<Names>({ en: '' });
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setNames(category ? { ...category.names } : { en: '' }); setError(null); setFormError(null); } }, [open, category]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const payload = cleanNames(names) as Record<string, string>;
    const parsed = categorySchema.safeParse({ names: payload });
    if (!parsed.success) { setError(issuesToErrors(parsed.error)[0]?.code ?? 'invalid_value'); return; }
    setError(null);
    setBusy(true);
    try {
      const saved = category ? await patchCategory(category.id, payload) : await createCategory(payload);
      onSaved(saved, !category);
      onOpenChange(false);
    } catch (e) { setFormError(mdError(e)); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{category ? t('editTitle') : t('createTitle')}</DialogTitle>
            <DialogDescription>{t('description')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {formError ? <div role="alert" className="rounded-lg border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{formError}</div> : null}
            <FormField label={t('names')} hint={t('namesHint')} error={fieldErrorKey(error ?? undefined)} required>
              <TranslatableInput value={names} onChange={setNames} invalid={Boolean(error)} />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{c('cancel')}</Button>
            <Button type="submit" size="lg" loading={busy}>{category ? c('saveChanges') : c('create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CategoriesScreen() {
  const t = useTranslations('masterdata.categories');
  const c = useTranslations('common');
  const name = useLocalName();
  const mdError = useMdError();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const canManage = useCan('masterdata.manage');
  const [editing, setEditing] = useState<CategoryRecord | null>(null);
  const [open, setOpen] = useState(false);
  const list = useQuery({ queryKey: mdKeys.categories, queryFn: fetchCategories });

  const toggle = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => setCategoryActive(v.id, v.active),
    onSuccess: (_r, v) => { void qc.invalidateQueries({ queryKey: mdKeys.all }); toast({ title: v.active ? t('toast.activated') : t('toast.deactivated'), tone: 'success' }); },
    onError: (e) => toast({ title: t('toast.failed'), description: mdError(e), tone: 'danger' }),
  });
  async function askToggle(row: CategoryRecord) {
    if (row.isActive && !(await confirm({ title: t('deactivate.title', { name: name(row) }), description: t('deactivate.body'), confirmLabel: t('deactivate.confirm'), tone: 'danger' }))) return;
    toggle.mutate({ id: row.id, active: !row.isActive });
  }

  const columns: DataColumn<CategoryRecord>[] = [
    { id: 'name', header: t('columns.name'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => name(r), cell: (r) => <span className="break-words font-medium">{name(r)}</span> },
    { id: 'names', header: t('columns.otherNames'), accessor: (r) => Object.entries(r.names).filter(([k]) => k !== 'en').map(([, v]) => v).join(' / '), cell: (r) => <span className="break-words text-sm">{Object.entries(r.names).filter(([k]) => k !== 'en').map(([, v]) => v).join(' / ')}</span> },
    { id: 'status', header: t('columns.status'), accessor: (r) => (r.isActive ? 1 : 0), cell: (r) => <StatusPill tone={r.isActive ? 'success' : 'neutral'}>{r.isActive ? c('states.active') : c('states.inactive')}</StatusPill> },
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
        getRowId={(r) => r.id}
        defaultSort={{ id: 'name', dir: 'asc' }}
        loading={list.isLoading}
        error={list.isError ? t('page.loadError') : undefined}
        onRetry={() => void list.refetch()}
        layout="auto"
        rowActions={canManage ? (r) => (
          <div className="flex gap-1">
            <IconButton label={c('actions.edit')} onClick={() => { setEditing(r); setOpen(true); }} icon={<Pencil aria-hidden="true" className="size-5" />} />
            <IconButton label={r.isActive ? t('deactivate.action') : t('activate')} onClick={() => void askToggle(r)} icon={<Power aria-hidden="true" className="size-5" />} />
          </div>
        ) : undefined}
      />
      {canManage ? (
        <CategoryDialog open={open} onOpenChange={setOpen} category={editing}
          onSaved={(saved, created) => { void qc.invalidateQueries({ queryKey: mdKeys.all }); toast({ title: created ? t('toast.created', { name: name(saved) }) : t('toast.updated', { name: name(saved) }), tone: 'success' }); }} />
      ) : null}
    </div>
  );
}
