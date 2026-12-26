'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, DataTable, DateField, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, EmptyState, FilterBar, FormField, PageHeader, Textarea, type DataColumn } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { zonedEpoch } from '../lib/windows';
import { get, type Paged, type PunchRow, type Sheet } from './client';
import { DepartmentSelect, OptionalSelect, useAttError, useDepartments, useName, useSave, useShifts, useTimes } from './shared';

type Target = { kind: 'punches'; ids: string[] } | { kind: 'sheet'; id: string };
type Decision = Target & { decision: 'approve' | 'reject'; note?: string };

const dayParam = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export function ApprovalsScreen() {
  const t = useTranslations('attendance.approvals');
  const ui = useTranslations('attendance.ui');
  const sheetsT = useTranslations('attendance.sheets');
  const src = useTranslations('attendance.source');
  const dir = useTranslations('attendance.direction');
  const name = useName();
  const times = useTimes();
  const errorText = useAttError();
  const shifts = useShifts();
  const departments = useDepartments();
  // A link from the payroll run opens the list on the day that needs attention.
  const params = useSearchParams();
  const [from, setFrom] = useState<string | null>(dayParam(params.get('from')));
  const [to, setTo] = useState<string | null>(dayParam(params.get('to')));
  const [departmentId, setDepartment] = useState('');
  const [source, setSource] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [rejecting, setRejecting] = useState<Target | null>(null);
  const [note, setNote] = useState('');
  const changed = () => { setPage(1); setSelected([]); };
  const sheetQ = { status: 'submitted', from, to, departmentId, pageSize: 100 };
  const punchQ = {
    approval: 'pending', decidable: true, departmentId, source, page, pageSize: 50, dir: 'asc',
    from: from ? new Date(zonedEpoch(from, '00:00', times.zone)).toISOString() : undefined,
    to: to ? new Date(zonedEpoch(to, '23:59:59', times.zone)).toISOString() : undefined,
  };
  const showSheets = !source || source === 'shift_sheet';
  const showPunches = source !== 'shift_sheet';
  const sheets = useQuery({ queryKey: ['attendance', 'sheets', sheetQ], queryFn: () => get<Paged<Sheet>>('/api/attendance/sheets', sheetQ), enabled: showSheets });
  const punches = useQuery({ queryKey: ['attendance', 'punches', punchQ], queryFn: () => get<Paged<PunchRow>>('/api/attendance/punches', punchQ), enabled: showPunches, placeholderData: keepPreviousData });
  const decide = useSave<Decision>({
    label: t('title'),
    request: (v) => (v.kind === 'sheet'
      ? { route: `/api/attendance/sheets/${v.id}/decide`, body: { decision: v.decision, note: v.note }, orderKey: `sheet:${v.id}` }
      : { route: '/api/attendance/punches/decide', body: { ids: v.ids, decision: v.decision, note: v.note } }),
    onDone: () => { setSelected([]); setRejecting(null); setNote(''); },
  });
  const columns: DataColumn<PunchRow>[] = [
    { id: 'name', header: ui('employee'), mobile: 'title', hideable: false, cell: (r) => <span className="break-words">{r.code} {name(r)}</span> },
    { id: 'at', header: ui('time'), cell: (r) => <span className="flex flex-col tabular-nums"><span className="font-medium">{times.dateTime(r.at)}</span>{r.originalAt ? <span className="text-sm text-muted-foreground">{ui('original', { time: times.dateTime(r.originalAt) })}</span> : null}</span> },
    { id: 'dir', header: ui('direction'), cell: (r) => dir(r.direction as never) },
    { id: 'source', header: ui('source'), cell: (r) => src(r.source as never) },
    { id: 'enteredBy', header: ui('enteredBy'), cell: (r) => <span className="break-words">{r.enteredByName}</span> },
    { id: 'note', header: ui('note'), cell: (r) => <span className="break-words">{r.note}</span> },
  ];
  const nothing = (!showSheets || sheets.data?.total === 0) && (!showPunches || punches.data?.total === 0);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      <FilterBar activeCount={[from, to, departmentId, source].filter(Boolean).length} onReset={() => { setFrom(null); setTo(null); setDepartment(''); setSource(''); changed(); }}>
        <FormField label={ui('from')}><DateField value={from} onChange={(v) => { setFrom(v); changed(); }} /></FormField>
        <FormField label={ui('to')}><DateField value={to} onChange={(v) => { setTo(v); changed(); }} /></FormField>
        <DepartmentSelect value={departmentId} onChange={(v) => { setDepartment(v); changed(); }} />
        <OptionalSelect value={source} onChange={(v) => { setSource(v); changed(); }} label={ui('source')} empty={ui('allSources')} options={(['manual', 'correction', 'device', 'shift_sheet'] as const).map((v) => ({ value: v, label: src(v) }))} />
      </FilterBar>
      {nothing ? <EmptyState as="h2" title={t('none')} /> : null}
      {showSheets && sheets.data?.items.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{t('sheets')}</h2>
          <ul className="divide-y rounded-lg border">
            {sheets.data.items.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <Link href={`/attendance/sheets/${s.id}`} className="min-h-11 min-w-0 break-words underline-offset-4 hover:underline">
                  <span className="block font-semibold tabular-nums">{s.workDate} · {name(shifts.data?.find((x) => x.id === s.shiftId))}</span>
                  <span className="text-sm text-muted-foreground">{name(departments.data?.find((x) => x.id === s.departmentId)) || ui('allDepartments')} · {sheetsT('lines', { count: s.lineCount })}</span>
                </Link>
                <span className="flex gap-2">
                  <Button disabled={decide.isPending} onClick={() => decide.submit({ kind: 'sheet', id: s.id, decision: 'approve' })}>{ui('approve')}</Button>
                  <Button variant="outline" onClick={() => setRejecting({ kind: 'sheet', id: s.id })}>{ui('reject')}</Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {showPunches && punches.data?.total !== 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{t('punches')}</h2>
          {selected.length ? (
            <div className="sticky top-16 z-10 flex flex-wrap gap-2 rounded-lg border bg-muted p-2">
              <Button loading={decide.isPending} onClick={() => decide.submit({ kind: 'punches', ids: selected, decision: 'approve' })}>{t('approveSelected', { count: selected.length })}</Button>
              <Button variant="outline" onClick={() => setRejecting({ kind: 'punches', ids: selected })}>{t('rejectSelected', { count: selected.length })}</Button>
            </div>
          ) : null}
          <DataTable manual label={t('punches')} columns={columns} rows={punches.data?.items ?? []} getRowId={(r) => r.id} selectable selectedIds={selected} onSelectionChange={setSelected}
            total={punches.data?.total ?? 0} page={page} pageSize={50} onPageChange={(p) => { setPage(p); setSelected([]); }}
            loading={punches.isPending} error={punches.isError ? errorText(punches.error) : undefined} onRetry={() => void punches.refetch()} />
        </section>
      ) : null}
      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{ui('reject')}</DialogTitle></DialogHeader>
          <DialogBody><FormField label={ui('rejectNote')} required><Textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></FormField></DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)}>{ui('cancel')}</Button>
            <Button disabled={!note.trim()} loading={decide.isPending} onClick={() => rejecting && decide.submit({ ...rejecting, decision: 'reject', note: note.trim() })}>{ui('reject')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
