'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, DataTable, EmptyState, FilterBar, PageHeader, SearchInput, StatusPill, toast, type DataColumn } from '@/components/ui';
import { useCan } from '@/modules/auth/client';
import { get, type EmployeeRow, type Paged } from './client';
import { EmployeeDialog } from './EmployeeDialog';
import { AssignDialog, CsvImportDialog, GroupsDialog } from './EmployeeTools';
import { DepartmentSelect, OptionalSelect, useAttError, useDepartments, useName } from './shared';

export function EmployeesScreen() {
  const t = useTranslations('employees');
  const ui = useTranslations('attendance.ui');
  const statusT = useTranslations('attendance.employeeStatus');
  const name = useName();
  const errorText = useAttError();
  const canManage = useCan('hr.employees.manage');
  const departments = useDepartments();
  const [search, setSearch] = useState(useSearchParams().get('q') ?? '');
  const [departmentId, setDepartment] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState<{ id: string; dir: 'asc' | 'desc' } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<EmployeeRow | 'new' | 'csv' | 'groups' | 'assign' | null>(null);
  const q = { search, departmentId, status, page, pageSize, sort: sort?.id, dir: sort?.dir };
  const list = useQuery({ queryKey: ['attendance', 'employees', q], queryFn: () => get<Paged<EmployeeRow>>('/api/employees', q), placeholderData: keepPreviousData });
  const exportCsv = async () => {
    try {
      const file = await get<{ filename: string; csv: string }>('/api/employees/export');
      const url = URL.createObjectURL(new Blob([file.csv], { type: 'text/csv;charset=utf-8' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: file.filename });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast({ tone: 'danger', title: errorText(e) });
    }
  };
  const columns: DataColumn<EmployeeRow>[] = [
    { id: 'code', header: t('code'), sortable: true, accessor: (r) => r.code, cell: (r) => <span className="font-mono text-sm">{r.code}</span> },
    { id: 'name', header: t('name'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => name(r), cell: (r) => <span className="break-words font-medium">{name(r)}</span> },
    { id: 'dept', header: t('department'), cell: (r) => name(departments.data?.find((d) => d.id === r.departmentId)) },
    { id: 'joinDate', header: t('joinDate'), sortable: true, accessor: (r) => r.joinDate, cell: (r) => <span className="tabular-nums">{r.joinDate}</span> },
    { id: 'phone', header: t('phone'), cell: (r) => r.phone },
    { id: 'status', header: t('status'), cell: (r) => <StatusPill tone={r.status === 'active' ? 'success' : r.status === 'inactive' ? 'warning' : 'neutral'}>{statusT(r.status)}</StatusPill> },
  ];
  const close = () => { setOpen(null); setSelected([]); };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} actions={(
        <div className="flex flex-wrap gap-2">
          {canManage ? <Button onClick={() => setOpen('new')}>{t('add')}</Button> : null}
          {canManage ? <Button variant="outline" onClick={() => setOpen('groups')}>{t('groups')}</Button> : null}
          {canManage ? <Button variant="outline" onClick={() => setOpen('csv')}>{t('importCsv')}</Button> : null}
          <Button variant="outline" onClick={() => void exportCsv()}>{t('exportCsv')}</Button>
        </div>
      )} />
      <FilterBar search={<SearchInput value={search} onValueChange={(x) => { setSearch(x); setPage(1); }} label={ui('search')} placeholder={ui('search')} />}
        activeCount={[departmentId, status].filter(Boolean).length} onReset={() => { setDepartment(''); setStatus(''); setPage(1); }}>
        <DepartmentSelect value={departmentId} onChange={(x) => { setDepartment(x); setPage(1); }} />
        <OptionalSelect value={status} onChange={(x) => { setStatus(x); setPage(1); }} label={t('status')} empty={t('allStatuses')} options={(['active', 'inactive', 'terminated'] as const).map((s) => ({ value: s, label: statusT(s) }))} />
      </FilterBar>
      {selected.length ? <div><Button onClick={() => setOpen('assign')}>{t('assign', { count: selected.length })}</Button></div> : null}
      <DataTable manual label={t('title')} columns={columns} rows={list.data?.items ?? []} getRowId={(r) => r.id}
        sort={sort} onSortChange={(x) => { setSort(x); setPage(1); }}
        selectable={canManage} selectedIds={selected} onSelectionChange={setSelected} onRowClick={canManage ? setOpen : undefined}
        total={list.data?.total ?? 0} page={page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
        loading={list.isPending} error={list.isError ? errorText(list.error) : undefined} onRetry={() => void list.refetch()} emptyState={<EmptyState title={t('empty')} />} />
      {open === 'new' ? <EmployeeDialog employee={null} onClose={close} /> : null}
      {open && typeof open === 'object' ? <EmployeeDialog employee={open} onClose={close} /> : null}
      {open === 'csv' ? <CsvImportDialog onClose={close} /> : null}
      {open === 'groups' ? <GroupsDialog onClose={close} /> : null}
      {open === 'assign' ? <AssignDialog ids={selected} onClose={close} /> : null}
    </div>
  );
}
