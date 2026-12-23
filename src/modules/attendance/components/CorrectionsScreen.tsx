'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, DataTable, DateField, Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, FilterBar, PageHeader, SearchInput, SegmentedControl, StatusPill, type DataColumn } from '@/components/ui';
import { useCan } from '@/modules/auth/client';
import { zonedEpoch } from '../lib/windows';
import { asDate, get, type Paged, type PunchRow } from './client';
import { PunchForm } from './PunchForm';
import { useAttError, useName, useTimes } from './shared';

export function CorrectionsScreen() {
  const t = useTranslations('attendance.corrections');
  const ui = useTranslations('attendance.ui');
  const dir = useTranslations('attendance.direction');
  const src = useTranslations('attendance.source');
  const approval = useTranslations('attendance.approval');
  const name = useName();
  const times = useTimes();
  const errorText = useAttError();
  const canEnter = useCan('attendance.enter');
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<PunchRow | null>(null);
  const q = {
    search, page, pageSize: 25, source: tab === 'only' ? 'correction' : undefined,
    from: date ? new Date(zonedEpoch(date, '00:00', times.zone)).toISOString() : undefined,
    to: date ? new Date(zonedEpoch(date, '23:59:59', times.zone)).toISOString() : undefined,
  };
  const list = useQuery({ queryKey: ['attendance', 'punches', q], queryFn: () => get<Paged<PunchRow>>('/api/attendance/punches', q), placeholderData: keepPreviousData });
  const columns: DataColumn<PunchRow>[] = [
    { id: 'name', header: ui('employee'), mobile: 'title', hideable: false, cell: (r) => <span className="break-words">{r.code ? `${r.code} ${name(r)}` : r.devicePin}</span> },
    { id: 'at', header: ui('time'), cell: (r) => (
      <span className="flex flex-col tabular-nums"><span className="font-medium">{times.dateTime(r.at)}</span>{r.originalAt ? <span className="text-sm text-muted-foreground">{ui('original', { time: times.dateTime(r.originalAt) })}</span> : null}</span>
    ) },
    { id: 'dir', header: ui('direction'), cell: (r) => dir(r.direction as never) },
    { id: 'source', header: ui('source'), cell: (r) => src(r.source as never) },
    { id: 'approval', header: ui('status'), cell: (r) => <StatusPill tone={r.approval === 'rejected' ? 'danger' : r.approval === 'pending' ? 'warning' : 'success'}>{approval(r.approval as never)}</StatusPill> },
    { id: 'note', header: ui('note'), cell: (r) => <span className="break-words">{[r.note, r.decisionNote].filter(Boolean).join(' / ')}</span> },
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      <SegmentedControl value={tab} onValueChange={(v) => { setTab(v); setPage(1); }} aria-label={t('title')} options={[{ value: 'all', label: t('all') }, { value: 'only', label: t('only') }]} />
      <FilterBar search={<SearchInput value={search} onValueChange={(v) => { setSearch(v); setPage(1); }} label={ui('search')} placeholder={ui('search')} />} activeCount={date ? 1 : 0} onReset={() => setDate(null)}>
        <DateField value={date} onChange={(v) => { setDate(v); setPage(1); }} max="today" />
      </FilterBar>
      <DataTable manual label={t('title')} columns={columns} rows={list.data?.items ?? []} getRowId={(r) => r.id}
        total={list.data?.total ?? 0} page={page} pageSize={25} onPageChange={setPage}
        loading={list.isPending} error={list.isError ? errorText(list.error) : undefined} onRetry={() => void list.refetch()}
        rowActions={canEnter ? (r) => (r.employeeId && r.approval !== 'rejected' ? <Button variant="outline" onClick={() => setEditing(r)}>{ui('correct')}</Button> : null) : undefined} />
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('dialog')}</DialogTitle><DialogDescription>{t('hint')}</DialogDescription></DialogHeader>
          <DialogBody>{editing ? <PunchForm correct={{ punchId: editing.id, at: asDate(editing.at).toISOString(), direction: editing.direction }} onDone={() => setEditing(null)} /> : null}</DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}
