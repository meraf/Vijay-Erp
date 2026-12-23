'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, DataTable, DateField, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, EmptyState, FormField, PageHeader, Select, StatusPill, type DataColumn } from '@/components/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { useCan } from '@/modules/auth/client';
import { get, type Paged, type Sheet } from './client';
import { DepartmentSelect, OptionalSelect, useAttError, useDepartments, useName, useSave, useShifts, useTimes } from './shared';

export const SHEET_TONE = { draft: 'neutral', submitted: 'warning', approved: 'success', rejected: 'danger' } as const;

export function SheetsScreen() {
  const t = useTranslations('attendance.sheets');
  const ui = useTranslations('attendance.ui');
  const status = useTranslations('attendance.sheetStatus');
  const name = useName();
  const times = useTimes();
  const router = useRouter();
  const errorText = useAttError();
  const canCreate = useCan('attendance.sheets');
  const shifts = useShifts();
  const departments = useDepartments();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [workDate, setDate] = useState(times.today);
  const [shiftId, setShift] = useState('');
  const [departmentId, setDepartment] = useState('');
  const [filter, setFilter] = useState('');
  const q = { page, pageSize: 25, status: filter };
  const list = useQuery({ queryKey: ['attendance', 'sheets', q], queryFn: () => get<Paged<Sheet>>('/api/attendance/sheets', q), placeholderData: keepPreviousData });
  const create = useSave<{ workDate: string; shiftId: string; departmentId: string | null }>({
    label: t('new'),
    request: (body) => ({ route: '/api/attendance/sheets', body }),
    onDone: (result) => { setOpen(false); if (result.status === 'sent') router.push(`/attendance/sheets/${(result.data as { id: string }).id}`); },
  });
  const columns: DataColumn<Sheet>[] = [
    { id: 'date', header: ui('date'), mobile: 'title', cell: (r) => <Link href={`/attendance/sheets/${r.id}`} className="font-semibold tabular-nums underline underline-offset-4">{r.workDate}</Link> },
    { id: 'shift', header: t('shift'), cell: (r) => name(shifts.data?.find((s) => s.id === r.shiftId)) },
    { id: 'dept', header: ui('department'), cell: (r) => name(departments.data?.find((d) => d.id === r.departmentId)) || ui('allDepartments') },
    { id: 'lines', header: ui('employee'), cell: (r) => t('lines', { count: r.lineCount }) },
    { id: 'status', header: ui('status'), cell: (r) => <StatusPill tone={SHEET_TONE[r.status]}>{status(r.status)}</StatusPill> },
  ];
  const active = (shifts.data ?? []).filter((s) => s.active);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} actions={canCreate ? <Button onClick={() => setOpen(true)}>{t('new')}</Button> : undefined} />
      <div className="max-w-xs">
        <OptionalSelect value={filter} onChange={(v) => { setFilter(v); setPage(1); }} label={ui('status')} empty={ui('allStatuses')}
          options={(['draft', 'submitted', 'approved', 'rejected'] as const).map((v) => ({ value: v, label: status(v) }))} />
      </div>
      <DataTable manual label={t('title')} columns={columns} rows={list.data?.items ?? []} getRowId={(r) => r.id}
        total={list.data?.total ?? 0} page={page} pageSize={25} onPageChange={setPage} loading={list.isPending}
        error={list.isError ? errorText(list.error) : undefined} onRetry={() => void list.refetch()} emptyState={<EmptyState title={t('none')} />} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('new')}</DialogTitle></DialogHeader>
          <DialogBody className="flex flex-col gap-3">
            <FormField label={ui('date')} required><DateField value={workDate} onChange={(v) => setDate(v ?? times.today)} max="today" required /></FormField>
            <FormField label={t('shift')} required hint={shifts.data && !active.length ? t('noShift') : undefined}>
              <Select value={shiftId || undefined} onValueChange={setShift} aria-label={t('shift')} options={active.map((s) => ({ value: s.id, label: `${name(s)} (${s.start}–${s.end})` }))} />
            </FormField>
            <FormField label={ui('department')}><DepartmentSelect value={departmentId} onChange={setDepartment} /></FormField>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{ui('cancel')}</Button>
            <Button disabled={!shiftId} loading={create.isPending} onClick={() => create.submit({ workDate, shiftId, departmentId: departmentId || null })}>{t('create')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
