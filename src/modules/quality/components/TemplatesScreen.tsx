'use client';

import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { FlaskConical, History, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import {
  Button, ConfirmDialog, DataTable, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, FormField, IconButton, PageHeader,
  SearchInput, Select, StatusPill, Tabs, TabsContent, TabsList, TabsTrigger, toast, type DataColumn,
} from '@/components/ui';
import { ItemPicker, useItems } from '@/modules/inventory/components/pickers';
import { useCan } from '@/modules/auth/client';
import { PARAM_GROUPS, type ParameterRow, type ParamGroup, type TemplateRow, type TemplateVersionRow } from '../lib/types';
import { ParameterDialog } from './ParameterDialog';
import { LimitText } from './QcShared';
import { TemplateBuilder } from './TemplateBuilder';
import { deleteParameter, fetchParameters, fetchTemplate, fetchTemplates, postExample, postTemplateActive, qcKeys } from './qc-client';
import { fe, useQcDate, useQcError, useQcName } from './use-qc';

/** Parameter library and test templates. Viewing needs `quality.view`; every change needs `quality.templates`. */
export function TemplatesScreen() {
  const t = useTranslations('qc.templates');
  const canManage = useCan('quality.templates');
  const params = useQuery({ queryKey: qcKeys.parameters(), queryFn: fetchParameters });
  const templates = useQuery({ queryKey: qcKeys.templates(), queryFn: fetchTemplates });
  const [building, setBuilding] = useState<{ template?: TemplateRow; latest?: TemplateVersionRow } | null>(null);
  const [example, setExample] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('title')} description={t('description')}
        actions={canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button size="lg" onClick={() => setBuilding({})} disabled={!params.data?.length}><Plus aria-hidden="true" className="size-5" />{t('new')}</Button>
            <Button size="lg" variant="outline" onClick={() => setExample(true)}><FlaskConical aria-hidden="true" className="size-5" />{t('loadExample')}</Button>
          </div>
        ) : null}
      />
      <Tabs defaultValue="templates">
        <TabsList aria-label={t('title')}>
          <TabsTrigger value="templates">{t('tabTemplates')}</TabsTrigger>
          <TabsTrigger value="parameters">{t('tabParameters')}</TabsTrigger>
        </TabsList>
        <TabsContent value="templates"><TemplateList templates={templates.data} loading={templates.isLoading} error={templates.isError} onRetry={() => void templates.refetch()} canManage={canManage} onEdit={setBuilding} /></TabsContent>
        <TabsContent value="parameters"><ParameterLibrary parameters={params.data} loading={params.isLoading} error={params.isError} onRetry={() => void params.refetch()} canManage={canManage} /></TabsContent>
      </Tabs>
      {building ? <TemplateBuilder key={building.template?.id ?? 'new'} open onOpenChange={(o) => { if (!o) setBuilding(null); }} template={building.template} latest={building.latest} parameters={params.data ?? []} /> : null}
      {example ? <ExampleDialog open onOpenChange={setExample} /> : null}
    </div>
  );
}

function TemplateList({ templates, loading, error, onRetry, canManage, onEdit }: {
  templates: TemplateRow[] | undefined; loading: boolean; error: boolean; onRetry: () => void; canManage: boolean; onEdit: (v: { template: TemplateRow; latest?: TemplateVersionRow }) => void;
}) {
  const t = useTranslations('qc.templates');
  const name = useQcName();
  const err = useQcError();
  const qc = useQueryClient();
  const { items } = useItems(['finished_product']);
  const [versions, setVersions] = useState<TemplateRow | null>(null);
  const [search, setSearch] = useState('');
  const toggle = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => postTemplateActive(v.id, v.active),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qcKeys.all }),
    onError: (e) => toast({ title: err.text(e), tone: 'danger' }),
  });
  const rows = useMemo(() => (templates ?? []).filter((x) => !search.trim() || [name(x), ...Object.values(x.names)].some((n) => n?.toLowerCase().includes(search.trim().toLowerCase()))), [templates, search, name]);
  const itemOf = (id: string | null) => items.find((i) => i.id === id);

  async function edit(template: TemplateRow) {
    try {
      const detail = await qc.fetchQuery({ queryKey: qcKeys.template(template.id), queryFn: () => fetchTemplate(template.id), staleTime: 0 });
      onEdit({ template, latest: detail.versions[0] });
    } catch (e) { toast({ title: err.text(e), tone: 'danger' }); }
  }

  const columns: DataColumn<TemplateRow>[] = [
    { id: 'name', header: t('columns.name'), mobile: 'title', hideable: false, accessor: (r) => name(r), cell: (r) => <span className="break-words font-medium">{name(r)}</span> },
    { id: 'product', header: t('columns.product'), accessor: (r) => itemOf(r.itemId)?.code ?? '', cell: (r) => <span className="break-words">{itemOf(r.itemId) ? `${itemOf(r.itemId)!.code} · ${name(itemOf(r.itemId)!)}` : t('categoryTemplate')}</span> },
    { id: 'version', header: t('columns.version'), align: 'end', accessor: (r) => r.latestVersion ?? 0, cell: (r) => <span className="tabular-nums">{r.latestVersion ? `v${r.latestVersion}` : ''}</span> },
    { id: 'active', header: t('columns.status'), accessor: (r) => (r.active ? 1 : 0), cell: (r) => <StatusPill tone={r.active ? 'success' : 'neutral'}>{t(r.active ? 'active' : 'inactive')}</StatusPill> },
  ];
  return (
    <div className="mt-4 flex flex-col gap-3">
      <div className="max-w-md"><SearchInput value={search} onValueChange={setSearch} placeholder={t('searchPlaceholder')} label={t('search')} /></div>
      <DataTable
        label={t('tableLabel')} columns={columns} rows={rows} getRowId={(r) => r.id} loading={loading} error={error ? t('loadError') : undefined} onRetry={onRetry} layout="auto"
        emptyState={<EmptyState title={t('empty')} description={canManage ? t('emptyHint') : undefined} />}
        rowActions={(r) => (
          <div className="flex gap-1">
            <IconButton label={t('versions')} onClick={() => setVersions(r)} icon={<History aria-hidden="true" className="size-5" />} />
            {canManage ? <IconButton label={t('edit')} onClick={() => void edit(r)} icon={<Pencil aria-hidden="true" className="size-5" />} /> : null}
            {canManage ? <IconButton label={t(r.active ? 'deactivate' : 'activate')} onClick={() => toggle.mutate({ id: r.id, active: !r.active })} icon={<Power aria-hidden="true" className="size-5" />} /> : null}
          </div>
        )}
      />
      {versions ? <VersionsDialog template={versions} onClose={() => setVersions(null)} /> : null}
    </div>
  );
}

function VersionsDialog({ template, onClose }: { template: TemplateRow; onClose: () => void }) {
  const t = useTranslations('qc.templates');
  const tg = useTranslations('quality.group');
  const name = useQcName();
  const when = useQcDate();
  const detail = useQuery({ queryKey: qcKeys.template(template.id), queryFn: () => fetchTemplate(template.id) });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent size="xl">
        <DialogHeader><DialogTitle>{t('versionsTitle', { name: name(template) })}</DialogTitle><DialogDescription>{t('versionsDescription')}</DialogDescription></DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          {detail.isLoading ? <p>{t('loading')}</p> : detail.isError ? <p role="alert" className="text-danger">{t('loadError')}</p> : null}
          {detail.data?.versions.map((v) => (
            <details key={v.id} className="rounded-xl border border-border p-3" open={v.version === detail.data!.versions[0]?.version}>
              <summary className="min-h-11 cursor-pointer break-words font-medium">{t('versionLine', { version: v.version, date: when(v.createdAt), count: v.parameters.length })}</summary>
              <p className="mt-2 break-words text-sm text-muted-foreground">{v.standardText}</p>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {v.parameters.map((p) => (
                  <li key={p.parameterId} className="flex flex-wrap justify-between gap-2 border-t border-border pt-1">
                    <span className="break-words">{name(p)} <span className="text-muted-foreground">({tg(p.group)})</span></span>
                    <span className="tabular-nums"><LimitText p={p} /></span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </DialogBody>
        <DialogFooter><Button size="lg" variant="outline" onClick={onClose}>{t('close')}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ParameterLibrary({ parameters, loading, error, onRetry, canManage }: { parameters: ParameterRow[] | undefined; loading: boolean; error: boolean; onRetry: () => void; canManage: boolean }) {
  const t = useTranslations('qc.parameters');
  const tg = useTranslations('quality.group');
  const tv = useTranslations('quality.valueType');
  const name = useQcName();
  const err = useQcError();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState<'all' | ParamGroup>('all');
  const [editing, setEditing] = useState<ParameterRow | 'new' | null>(null);
  const [removing, setRemoving] = useState<ParameterRow | null>(null);
  const rows = useMemo(() => (parameters ?? []).filter((p) => (group === 'all' || p.group === group)
    && (!search.trim() || p.key.includes(search.trim().toLowerCase()) || Object.values(p.names).some((n) => n?.toLowerCase().includes(search.trim().toLowerCase())))), [parameters, group, search]);
  const columns: DataColumn<ParameterRow>[] = [
    { id: 'name', header: t('columns.name'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => name(r), cell: (r) => <span className="break-words font-medium">{name(r)}</span> },
    { id: 'key', header: t('columns.key'), accessor: (r) => r.key, cell: (r) => <span className="font-mono text-sm">{r.key}</span> },
    { id: 'group', header: t('columns.group'), accessor: (r) => tg(r.group), cell: (r) => tg(r.group) },
    { id: 'type', header: t('columns.type'), accessor: (r) => tv(r.valueType), cell: (r) => tv(r.valueType) },
    { id: 'unit', header: t('columns.unit'), accessor: (r) => r.unit ?? '', cell: (r) => r.unit ?? '' },
    { id: 'formula', header: t('columns.formula'), accessor: (r) => r.formula ?? '', cell: (r) => (r.formula ? <span className="break-all font-mono text-sm">{r.formula}</span> : ''), defaultHidden: true },
  ];
  return (
    <div className="mt-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-56 flex-1"><SearchInput value={search} onValueChange={setSearch} placeholder={t('searchPlaceholder')} label={t('search')} /></div>
        <Select value={group} onValueChange={(v) => setGroup(v as 'all' | ParamGroup)} aria-label={t('columns.group')} options={[{ value: 'all', label: t('allGroups') }, ...PARAM_GROUPS.map((g) => ({ value: g, label: tg(g) }))]} />
        {canManage ? <Button size="lg" onClick={() => setEditing('new')}><Plus aria-hidden="true" className="size-5" />{t('new')}</Button> : null}
      </div>
      <DataTable
        label={t('tableLabel')} columns={columns} rows={rows} getRowId={(r) => r.id} loading={loading} error={error ? t('loadError') : undefined} onRetry={onRetry} layout="auto"
        emptyState={<EmptyState title={t('empty')} description={canManage ? t('emptyHint') : undefined} />}
        rowActions={canManage ? (r) => (
          <div className="flex gap-1">
            <IconButton label={t('edit')} onClick={() => setEditing(r)} icon={<Pencil aria-hidden="true" className="size-5" />} />
            <IconButton label={t('delete')} onClick={() => setRemoving(r)} icon={<Trash2 aria-hidden="true" className="size-5" />} />
          </div>
        ) : undefined}
      />
      {editing ? <ParameterDialog key={editing === 'new' ? 'new' : editing.id} open onOpenChange={(o) => { if (!o) setEditing(null); }} parameter={editing === 'new' ? undefined : editing} all={parameters ?? []} /> : null}
      {removing ? (
        <ConfirmDialog open onOpenChange={(o) => { if (!o) setRemoving(null); }} tone="danger" title={t('deleteTitle', { name: name(removing) })} description={t('deleteBody')} confirmLabel={t('delete')} cancelLabel={t('cancel')}
          onConfirm={async () => {
            try { await deleteParameter(removing.id); void qc.invalidateQueries({ queryKey: qcKeys.all }); toast({ title: t('deleted'), tone: 'success' }); setRemoving(null); } catch (e) { toast({ title: err.text(e), tone: 'danger' }); setRemoving(null); }
          }} />
      ) : null}
    </div>
  );
}

/** Loads the example from the proposal for one product. It is labelled "example only" in all four languages and must be confirmed by the QC manager. */
function ExampleDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('qc.templates.example');
  const qc = useQueryClient();
  const err = useQcError();
  const { items } = useItems(['finished_product']);
  const [itemId, setItemId] = useState('');
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const load = useMutation({
    mutationFn: () => postExample({ itemId }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: qcKeys.all }); toast({ title: t('loaded'), tone: 'success' }); onOpenChange(false); },
    onError: (e) => setFormError(err.text(e)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader><DialogTitle>{t('title')}</DialogTitle><DialogDescription>{t('description')}</DialogDescription></DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <p role="note" className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">{t('warning')}</p>
          <FormField label={t('product')} required error={tried && !itemId ? fe('product_required') : undefined}><ItemPicker value={itemId} items={items} invalid={tried && !itemId} onChange={(i) => setItemId(i?.id ?? '')} /></FormField>
          {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
          <Button size="lg" loading={load.isPending} onClick={() => { setTried(true); setFormError(null); if (itemId) load.mutate(); }}>{t('load')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
