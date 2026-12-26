'use client';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  Button, DataTable, DateField, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, EmptyState, FormField,
  Input, PageHeader, SearchInput, Select, StatusPill, toast, useConfirm,
} from '@/components/ui';
import { useRouter } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { useOfflineMutation } from '@/modules/offline/client/hooks';
import { suggestedEnd } from '../lib/period';
import type { PeriodRow } from '../lib/types';
import { PERIOD_TONE, Problem, RUN_TONE, useFormats, usePayrollConfig, useProblem } from './run-shared';

const STATUSES = ['open', 'processing', 'approved', 'locked'] as const;

export function PeriodsScreen({ canRun }: { canRun: boolean }) {
  const t = useTranslations('payroll');
  const router = useRouter();
  const confirm = useConfirm();
  const problem = useProblem();
  const config = usePayrollConfig();
  const f = useFormats(config.data);
  const list = useQuery({ queryKey: ['payroll', 'periods'], queryFn: () => apiFetch<PeriodRow[]>('/api/payroll/periods') });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ from: '', to: '', name: '' });

  const create = useOfflineMutation<typeof form>({
    request: (body) => ({ route: '/api/payroll/periods', method: 'POST', body, label: t('newPeriod') }),
    onSaved: (result) => {
      setOpen(false);
      setForm({ from: '', to: '', name: '' });
      toast({ title: result.status === 'queued' ? t('savedDevice') : t('saved'), tone: 'success' });
      void list.refetch();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiFetch('/api/payroll/periods', { method: 'DELETE', body: { id }, mutationId: true }),
    onSuccess: () => void list.refetch(),
    onError: (e) => toast({ title: problem(e) ?? t('failed'), tone: 'danger' }),
  });

  const range = (from: string, to: string) => (from && to ? t('range', { from, to }) : '');
  // The name follows the dates until the admin types one.
  const setDates = (from: string, to: string) => {
    create.reset();
    setForm((old) => ({ from, to, name: old.name === range(old.from, old.to) ? range(from, to) : old.name }));
  };
  const rows = (list.data ?? []).filter((p) => (status === 'all' || p.status === status)
    && `${p.name} ${p.runNumber ?? ''} ${p.from} ${p.to}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader title={t('periods')} actions={canRun ? <Button onClick={() => setOpen(true)}>{t('newPeriod')}</Button> : null} />
      <div className="grid gap-2 sm:grid-cols-[1fr_14rem]">
        <SearchInput value={search} onValueChange={setSearch} label={t('search')} />
        <Select aria-label={t('status')} value={status} onValueChange={setStatus}
          options={[{ value: 'all', label: t('allStatuses') }, ...STATUSES.map((s) => ({ value: s, label: t(`periodStatus.${s}`) }))]} />
      </div>
      <DataTable<PeriodRow>
        label={t('periods')}
        rows={rows}
        getRowId={(p) => p.id}
        loading={list.isPending}
        error={list.error ? problem(list.error) : undefined}
        onRetry={() => void list.refetch()}
        emptyState={<EmptyState title={t('noPeriods')} description={canRun ? t('noPeriodsHint') : undefined} />}
        onRowClick={(p) => router.push(`/payroll/run/${p.id}`)}
        columns={[
          { id: 'name', header: t('periodName'), accessor: (p) => p.name, cell: (p) => p.name, sortable: true, mobile: 'title' },
          { id: 'from', header: t('dates'), accessor: (p) => p.from, sortable: true, cell: (p) => t('range', { from: f.date(p.from), to: f.date(p.to) }) },
          { id: 'status', header: t('status'), accessor: (p) => p.status, cell: (p) => <StatusPill tone={PERIOD_TONE[p.status]}>{t(`periodStatus.${p.status}`)}</StatusPill> },
          { id: 'run', header: t('run'), accessor: (p) => p.runNumber ?? '', cell: (p) => (p.runStatus
            ? <span className="inline-flex flex-wrap items-center gap-2">{p.runNumber}<StatusPill tone={RUN_TONE[p.runStatus]}>{t(`runStatus.${p.runStatus}`)}</StatusPill></span>
            : t('notStarted')) },
          { id: 'net', header: t('net'), accessor: (p) => p.net, sortType: 'decimal', align: 'end', sortable: true, cell: (p) => f.money(p.net) },
        ]}
        rowActions={(p) => (
          <>
            <Button variant="outline" onClick={() => router.push(`/payroll/run/${p.id}`)}>{t('open')}</Button>
            {canRun && !p.runId ? (
              <Button variant="outline" disabled={remove.isPending} onClick={async () => {
                if (await confirm({ title: t('deletePeriodTitle'), description: t('deletePeriodText', { name: p.name }), confirmLabel: t('delete'), tone: 'danger' })) remove.mutate(p.id);
              }}>{t('delete')}</Button>
            ) : null}
          </>
        )}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader><DialogTitle>{t('newPeriod')}</DialogTitle></DialogHeader>
          <DialogBody className="space-y-3">
            <FormField label={t('from')} required>
              <DateField value={form.from || null} onChange={(v) => setDates(v ?? '', v ? (suggestedEnd(v, config.data?.periodType ?? 'monthly') ?? form.to) : form.to)} />
            </FormField>
            <FormField label={t('to')} required>
              <DateField value={form.to || null} min={form.from || undefined} onChange={(v) => setDates(form.from, v ?? '')} />
            </FormField>
            <FormField label={t('periodName')} required>
              <Input value={form.name} maxLength={80} onChange={(e) => { create.reset(); setForm({ ...form, name: e.target.value }); }} />
            </FormField>
            <Problem error={create.error} />
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t('cancel')}</Button>
            <Button loading={create.isPending} disabled={!form.from || !form.to || !form.name.trim() || form.to < form.from} onClick={() => create.mutate(form)}>{t('create')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
