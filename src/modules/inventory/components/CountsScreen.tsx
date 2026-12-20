'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo, useState, type FormEvent } from 'react';
import { Button, Checkbox, DataTable, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, IconButton, PageHeader, SegmentedControl, StatusPill, Tabs, TabsList, TabsTrigger, Textarea, toast, type DataColumn } from '@/components/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { newId } from '@/lib/ids';
import { useCan } from '@/modules/auth/client';
import { useOfflineMutation } from '@/modules/offline/client';
import { fetchCounts, invKeys } from './inv-client';
import { ItemPicker, useItems } from './pickers';
import { COUNT_STATUSES, countTone } from '../lib/screen-logic';
import type { CountListRow } from '../server/queries';
import { useInvError, useInvName } from './use-inv';

const asDate = (text: string) => new Date(text.includes('T') || text.endsWith('Z') ? text : text.replace(' ', 'T') + 'Z');

export function CountsScreen() {
  const t = useTranslations('inv.counts');
  const ts = useTranslations('stock_counts.status');
  const c = useTranslations('common');
  const tOffline = useTranslations('offline');
  const format = useFormatter();
  const name = useInvName();
  const invError = useInvError();
  const router = useRouter();
  const qc = useQueryClient();
  const canCount = useCan('inventory.count');
  const { items } = useItems();
  const [status, setStatus] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<'all' | 'items'>('all');
  const [chosen, setChosen] = useState<string[]>([]);
  const [blind, setBlind] = useState(false);
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const query = { status: status === 'all' ? undefined : status, page, pageSize };
  const list = useQuery({ queryKey: invKeys.counts(query), queryFn: () => fetchCounts(query), placeholderData: keepPreviousData });
  const create = useOfflineMutation<{ id: string; itemIds?: string[]; blind: boolean; note?: string }>({
    request: (body) => ({ route: '/api/inventory/counts', method: 'POST', body, orderKey: 'inventory:counts', entity: { type: 'inventory' }, label: t('createLabel') }),
  });
  const chosenItems = useMemo(() => chosen.map((id) => items.find((i) => i.id === id)).filter((i): i is NonNullable<typeof i> => Boolean(i)), [chosen, items]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (scope === 'items' && !chosen.length) { setFormError(t('chooseItems')); return; }
    const id = newId();
    try {
      const result = await create.mutateAsync({ id, itemIds: scope === 'items' ? chosen : undefined, blind, note: note.trim() || undefined });
      setOpen(false); setChosen([]); setNote(''); setBlind(false); setScope('all');
      void qc.invalidateQueries({ queryKey: invKeys.all });
      if (result.status === 'sent') router.push(`/inventory/counts/${id}`);
      else toast({ title: tOffline('saveState.device'), description: t('pendingNumber'), tone: 'info' });
    } catch (error) {
      setFormError(invError.text(error));
    }
  }

  const columns: DataColumn<CountListRow>[] = [
    { id: 'number', header: t('columns.number'), mobile: 'title', hideable: false, accessor: (r) => r.number, cell: (r) => <Link href={`/inventory/counts/${r.id}`} className="font-mono text-sm font-semibold underline-offset-4 hover:underline">{r.number}</Link> },
    { id: 'status', header: t('columns.status'), accessor: (r) => r.status, cell: (r) => <StatusPill tone={countTone(r.status)}>{ts(r.status as never)}</StatusPill> },
    { id: 'scope', header: t('columns.scope'), accessor: (r) => r.scope, cell: (r) => (r.scope === 'all' ? t('scopeAll') : t('scopeItems')) },
    { id: 'blind', header: t('columns.blind'), accessor: (r) => (r.blind ? 1 : 0), cell: (r) => (r.blind ? t('blindYes') : '') },
    { id: 'progress', header: t('columns.progress'), align: 'end', accessor: (r) => r.counted, cell: (r) => t('progress', { counted: r.counted, lines: r.lines }) },
    { id: 'created', header: t('columns.created'), accessor: (r) => r.createdAt, cell: (r) => format.dateTime(asDate(r.createdAt), { dateStyle: 'medium', timeStyle: 'short' }) },
    { id: 'by', header: t('columns.by'), defaultHidden: true, accessor: (r) => r.createdByName ?? '', cell: (r) => r.createdByName ?? '' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} actions={canCount ? <Button onClick={() => { setFormError(null); setOpen(true); }}><Plus aria-hidden="true" className="size-5" />{t('new')}</Button> : undefined} />
      <Tabs value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
        <TabsList aria-label={t('statusTabs')}>
          <TabsTrigger value="all">{c('states.all')}</TabsTrigger>
          {COUNT_STATUSES.map((s) => <TabsTrigger key={s} value={s}>{ts(s as never)}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <DataTable
        manual label={t('tableLabel')} columns={columns} rows={list.data?.rows ?? []} getRowId={(r) => r.id}
        page={page} pageSize={pageSize} total={list.data?.total ?? 0} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
        loading={list.isLoading} error={list.isError ? t('loadError') : undefined} onRetry={() => void list.refetch()} layout="auto"
        onRowClick={(r) => router.push(`/inventory/counts/${r.id}`)}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="lg">
          <form onSubmit={submit} noValidate>
            <DialogHeader><DialogTitle>{t('new')}</DialogTitle><DialogDescription>{t('newBody')}</DialogDescription></DialogHeader>
            <DialogBody className="flex flex-col gap-4">
              <FormField label={t('scope')}>
                <SegmentedControl value={scope} onValueChange={(v) => setScope(v as 'all' | 'items')} aria-label={t('scope')} options={[{ value: 'all', label: t('scopeAll') }, { value: 'items', label: t('scopeItems') }]} />
              </FormField>
              {scope === 'items' ? (
                <FormField label={t('items')} hint={t('itemsHint')}>
                  <div className="flex flex-col gap-2">
                    <ItemPicker value="" items={items.filter((i) => !chosen.includes(i.id))} onChange={(i) => { if (i) setChosen((x) => [...x, i.id]); }} />
                    {chosenItems.map((i) => (
                      <div key={i.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-1 text-sm">
                        <span className="min-w-0 break-words">{i.code} · {name(i)}</span>
                        <IconButton variant="ghost" label={t('removeItem', { code: i.code })} onClick={() => setChosen((x) => x.filter((id) => id !== i.id))} icon={<X aria-hidden="true" className="size-4" />} />
                      </div>
                    ))}
                  </div>
                </FormField>
              ) : null}
              <Checkbox checked={blind} onCheckedChange={setBlind} label={t('blind')} description={t('blindHint')} />
              <FormField label={t('note')}><Textarea value={note} rows={2} maxLength={500} onChange={(e) => setNote(e.target.value)} /></FormField>
              {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" size="lg" onClick={() => setOpen(false)}>{t('cancel')}</Button>
              <Button type="submit" size="lg" loading={create.isPending}>{t('create')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
