'use client';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Combobox, DataTable, EmptyState, FormField, NumberField, PageHeader, SearchInput, Select,
  StatusPill, Textarea, toast, useConfirm,
} from '@/components/ui';
import { apiFetch } from '@/lib/api/client';
import { useOfflineMutation } from '@/modules/offline/client/hooks';
import { adjustmentInput, type AdjustmentInput } from '../lib/adjustment';
import type { AdjustmentOptions, AdjustmentRow, PeriodRow } from '../lib/types';
import { Note, Problem, useFormats, usePayrollConfig, useProblem } from './run-shared';

const EMPTY = { periodId: '', employeeId: '', componentKey: 'other', amount: '', reason: '' };

export function AdjustmentsScreen({ canAdjust }: { canAdjust: boolean }) {
  const t = useTranslations('payroll');
  const confirm = useConfirm();
  const problem = useProblem();
  const config = usePayrollConfig();
  const f = useFormats(config.data);
  const [form, setForm] = useState(EMPTY);
  const [search, setSearch] = useState('');
  const list = useQuery({ queryKey: ['payroll', 'adjustments'], queryFn: () => apiFetch<AdjustmentRow[]>('/api/payroll/adjustments') });
  const periods = useQuery({ queryKey: ['payroll', 'periods'], queryFn: () => apiFetch<PeriodRow[]>('/api/payroll/periods'), enabled: canAdjust });
  const options = useQuery({
    queryKey: ['payroll', 'adjustment-options', form.periodId], enabled: canAdjust && Boolean(form.periodId),
    queryFn: () => apiFetch<AdjustmentOptions>('/api/payroll/adjustments/options', { query: { periodId: form.periodId } }),
  });
  const open = (periods.data ?? []).filter((p) => p.status === 'open' || p.status === 'processing');
  const person = options.data?.employees.find((e) => e.employeeId === form.employeeId);

  const save = useOfflineMutation<AdjustmentInput>({
    request: (body) => ({ route: '/api/payroll/adjustments', method: 'POST', body, label: t('addAdjustment') }),
    onSaved: (result) => {
      setForm({ ...EMPTY, periodId: form.periodId });
      toast({ title: result.status === 'queued' ? t('savedDevice') : t('saved'), tone: 'success' });
      void list.refetch();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiFetch('/api/payroll/adjustments', { method: 'DELETE', body: { id }, mutationId: true }),
    onSuccess: () => void list.refetch(),
    onError: (e) => toast({ title: problem(e) ?? t('failed'), tone: 'danger' }),
  });
  const set = (patch: Partial<typeof EMPTY>) => { save.reset(); setForm((old) => ({ ...old, ...patch })); };
  const parsed = adjustmentInput.safeParse(form);
  const component = (r: AdjustmentRow) => (r.componentKey === 'other' ? t('otherEarning') : f.name(r.componentNames) || r.componentKey);
  const rows = (list.data ?? []).filter((r) => `${r.code} ${f.name(r.names)} ${r.period} ${r.reason}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader title={t('adjustments')} />
      {canAdjust ? (
        <Card>
          <CardHeader><CardTitle as="h2">{t('addAdjustment')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {periods.data && !open.length ? <Note>{t('noOpenPeriod')}</Note> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label={t('period')} required>
                <Select value={form.periodId || undefined} placeholder={t('choose')} onValueChange={(periodId) => set({ periodId, employeeId: '', componentKey: 'other' })}
                  options={open.map((p) => ({ value: p.id, label: p.name }))} />
              </FormField>
              <FormField label={t('employee')} required>
                <Combobox value={form.employeeId || null} placeholder={t('choose')} disabled={!form.periodId} onValueChange={(v) => set({ employeeId: v ?? '', componentKey: 'other' })}
                  options={(options.data?.employees ?? []).map((e) => ({ value: e.employeeId, label: `${e.code} ${f.name(e.names)}` }))} />
              </FormField>
              <FormField label={t('component')} required>
                <Select value={form.componentKey} onValueChange={(componentKey) => set({ componentKey })}
                  options={[{ value: 'other', label: t('otherEarning') }, ...(person?.components ?? []).filter((c) => c.key !== 'other').map((c) => ({ value: c.key, label: f.name(c.names) }))]} />
              </FormField>
              <FormField label={t('signedAmount')} required>
                <NumberField value={form.amount} allowNegative onValueChange={(amount) => set({ amount })} />
              </FormField>
            </div>
            <FormField label={t('reason')} required><Textarea value={form.reason} maxLength={300} onChange={(e) => set({ reason: e.target.value })} /></FormField>
            <Problem error={save.error ?? options.error ?? periods.error} />
            <Button loading={save.isPending} disabled={!parsed.success} onClick={() => { if (parsed.success) save.mutate(parsed.data); }}>{t('save')}</Button>
          </CardContent>
        </Card>
      ) : null}
      <SearchInput value={search} onValueChange={setSearch} label={t('search')} />
      <DataTable<AdjustmentRow>
        label={t('adjustments')}
        rows={rows}
        getRowId={(r) => r.id}
        loading={list.isPending}
        error={list.error ? problem(list.error) : undefined}
        onRetry={() => void list.refetch()}
        emptyState={<EmptyState title={t('noAdjustments')} />}
        columns={[
          { id: 'employee', header: t('employee'), accessor: (r) => r.code, sortable: true, mobile: 'title', cell: (r) => `${r.code} ${f.name(r.names)}` },
          { id: 'period', header: t('period'), accessor: (r) => r.period, sortable: true, cell: (r) => r.period },
          { id: 'component', header: t('component'), accessor: component, cell: component },
          { id: 'amount', header: t('amount'), accessor: (r) => r.amount, sortType: 'decimal', sortable: true, align: 'end', cell: (r) => f.money(r.amount, true) },
          { id: 'reason', header: t('reason'), accessor: (r) => r.reason, cell: (r) => r.reason },
          { id: 'date', header: t('adjustedOn'), accessor: (r) => r.adjustedOn, sortable: true, cell: (r) => f.date(r.adjustedOn) },
          { id: 'createdBy', header: t('createdBy'), accessor: (r) => r.createdBy ?? '', cell: (r) => r.createdBy ?? '—' },
          { id: 'approvedBy', header: t('approvedBy'), accessor: (r) => r.approvedBy ?? '', cell: (r) => r.approvedBy ?? <StatusPill tone="warning">{t('awaiting')}</StatusPill> },
        ]}
        rowActions={canAdjust ? (r) => (r.closed ? null : (
          <Button variant="outline" disabled={remove.isPending} onClick={async () => {
            if (await confirm({ title: t('removeTitle'), description: t('removeText'), confirmLabel: t('remove'), tone: 'danger' })) remove.mutate(r.id);
          }}>{t('remove')}</Button>
        )) : undefined}
      />
    </div>
  );
}
