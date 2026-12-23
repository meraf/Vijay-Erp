'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, DataTable, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, EmptyState, FileDropzone, PageHeader, toast, type DataColumn } from '@/components/ui';
import { ApiError } from '@/lib/api/client';
import { newId } from '@/lib/ids';
import { useCan } from '@/modules/auth/client';
import { get, type Paged, type PunchRow } from './client';
import { EmployeePicker, useAttError, useSave, useTimes } from './shared';

interface Summary { ready: number; unmatched: number; duplicates: number; errorCount: number; errors: { line: number; code: string }[] }

async function sendFile<T>(url: string, file: File, mutationId?: string): Promise<T> {
  const body = new FormData();
  body.set('file', file);
  const res = await fetch(url, { method: 'POST', body, credentials: 'same-origin', headers: mutationId ? { 'X-Client-Mutation-Id': mutationId } : {} })
    .catch(() => { throw new ApiError('network_error'); });
  const out = (await res.json().catch(() => null)) as { ok?: boolean; data?: T; error?: { code: string; params?: Record<string, unknown> } } | null;
  if (out?.ok) return out.data as T;
  throw new ApiError(out?.error?.code ?? 'bad_response', out?.error?.params ?? {}, res.status);
}

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations('attendance.unmatched');
  const errors = useTranslations('attendance.errors');
  const errorText = useAttError();
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [mutationId, setMutationId] = useState('');
  const fail = (e: unknown) => toast({ tone: 'danger', title: errorText(e) });
  const preview = useMutation({ mutationFn: (f: File) => sendFile<Summary>('/api/attendance/import/preview', f), onError: fail });
  const commit = useMutation({
    mutationFn: (f: File) => sendFile('/api/attendance/import', f, mutationId),
    onSuccess: () => { toast({ tone: 'success', title: t('imported') }); void client.invalidateQueries({ queryKey: ['attendance'] }); close(); },
    onError: fail,
  });
  const close = () => { setFile(null); preview.reset(); onClose(); };
  const summary = preview.data;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('import')}</DialogTitle></DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t('importHint')}</p>
          <FileDropzone accept={['.csv', '.xlsx']} maxSizeBytes={4_000_000} maxFiles={1} onFiles={([f]) => { if (!f) return; setFile(f); setMutationId(newId()); preview.mutate(f); }} />
          {file ? <p className="break-all text-sm font-medium">{file.name}</p> : null}
          {summary ? (
            <div role="status" className="text-sm">
              <p>{t('summary', { ready: summary.ready, unmatched: summary.unmatched, duplicates: summary.duplicates, errors: summary.errorCount })}</p>
              <ul className="max-h-40 overflow-y-auto text-danger">{summary.errors.map((e) => <li key={e.line}>{e.line}: {errors(e.code as never)}</li>)}</ul>
            </div>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button disabled={!file || !summary?.ready} loading={preview.isPending || commit.isPending} onClick={() => file && commit.mutate(file)}>{t('run')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function UnmatchedScreen() {
  const t = useTranslations('attendance.unmatched');
  const ui = useTranslations('attendance.ui');
  const dir = useTranslations('attendance.direction');
  const times = useTimes();
  const errorText = useAttError();
  const canAssign = useCan('attendance.enter');
  const canImport = useCan('attendance.import');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [assigning, setAssigning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [employeeId, setEmployee] = useState<string | null>(null);
  const q = { unmatched: true, page, pageSize: 50 };
  const list = useQuery({ queryKey: ['attendance', 'punches', q], queryFn: () => get<Paged<PunchRow>>('/api/attendance/punches', q), placeholderData: keepPreviousData });
  const assign = useSave<{ ids: string[]; employeeId: string }>({
    label: t('title'),
    request: (body) => ({ route: '/api/attendance/punches/assign', body }),
    onDone: () => { setSelected([]); setAssigning(false); setEmployee(null); },
  });
  const columns: DataColumn<PunchRow>[] = [
    { id: 'pin', header: t('pin'), mobile: 'title', cell: (r) => <span className="font-mono font-semibold">{r.devicePin}</span> },
    { id: 'at', header: ui('time'), cell: (r) => <span className="tabular-nums">{times.dateTime(r.at)}</span> },
    { id: 'dir', header: ui('direction'), cell: (r) => dir(r.direction as never) },
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} actions={canImport ? <Button onClick={() => setImporting(true)}>{t('import')}</Button> : undefined} />
      {canAssign && selected.length ? <div><Button onClick={() => setAssigning(true)}>{t('assign', { count: selected.length })}</Button></div> : null}
      <DataTable manual label={t('title')} columns={columns} rows={list.data?.items ?? []} getRowId={(r) => r.id}
        selectable={canAssign} selectedIds={selected} onSelectionChange={setSelected}
        total={list.data?.total ?? 0} page={page} pageSize={50} onPageChange={(p) => { setPage(p); setSelected([]); }}
        loading={list.isPending} error={list.isError ? errorText(list.error) : undefined} onRetry={() => void list.refetch()}
        emptyState={<EmptyState title={t('none')} />} />
      <Dialog open={assigning} onOpenChange={setAssigning}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('assign', { count: selected.length })}</DialogTitle></DialogHeader>
          <DialogBody><EmployeePicker value={employeeId} onChange={setEmployee} /></DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssigning(false)}>{ui('cancel')}</Button>
            <Button disabled={!employeeId} loading={assign.isPending} onClick={() => employeeId && assign.submit({ ids: selected, employeeId })}>{ui('save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ImportDialog open={importing} onClose={() => setImporting(false)} />
    </div>
  );
}
