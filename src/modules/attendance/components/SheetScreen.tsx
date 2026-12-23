'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { Button, FormField, Input, PageHeader, Skeleton, StatusPill, toast } from '@/components/ui';
import { useCan } from '@/modules/auth/client';
import { get, type SheetLine, type Sheet } from './client';
import { applyToAll, isAway, toPayload, type Exception, type GridLine } from './sheet-lines';
import { SHEET_TONE } from './SheetsScreen';
import { EmployeePicker, OptionalSelect, useAttError, useName, useSave, useShifts, useStaff, useTimes } from './shared';

/** Enter moves to the same column of the next row. */
function moveDown(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const column = [...document.querySelectorAll<HTMLInputElement>(`[data-col="${e.currentTarget.dataset.col}"]:not(:disabled)`)];
  column[column.indexOf(e.currentTarget) + 1]?.focus();
}

export function SheetScreen({ id }: { id: string }) {
  const t = useTranslations('attendance.sheet');
  const ui = useTranslations('attendance.ui');
  const exceptions = useTranslations('attendance.exceptions');
  const status = useTranslations('attendance.sheetStatus');
  const name = useName();
  const times = useTimes();
  const errorText = useAttError();
  const canEdit = useCan('attendance.sheets');
  const shifts = useShifts();
  const staff = useStaff();
  const sheet = useQuery({ queryKey: ['attendance', 'sheet', id], queryFn: () => get<Sheet & { lines: SheetLine[] }>(`/api/attendance/sheets/${id}`), refetchOnWindowFocus: false });
  const [lines, setLines] = useState<GridLine[]>([]);
  const [dirty, setDirty] = useState(false);
  const [queued, setQueued] = useState(false); // submitted on this device, not yet on the server
  useEffect(() => {
    if (sheet.data && !dirty) {
      setLines(sheet.data.lines.map((l) => ({ employeeId: l.employeeId, label: `${l.code} ${name(l)}`, exception: l.exception ?? '', inTime: times.clock(l.inAt), outTime: times.clock(l.outAt), note: l.note ?? '' })));
    }
  }, [sheet.data, dirty, name, times]);
  const request = { route: `/api/attendance/sheets/${id}/lines`, method: 'PUT' as const, orderKey: `sheet:${id}` };
  const submit = useSave<void>({
    label: t('submit'),
    quiet: true,
    request: () => ({ route: `/api/attendance/sheets/${id}/submit`, body: {}, orderKey: `sheet:${id}` }),
    onDone: (r) => {
      if (r.status === 'queued') setQueued(true);
      const skipped = r.status === 'sent' ? (r.data as { skipped: string[] }).skipped.length : 0;
      toast({ tone: r.status === 'sent' ? 'success' : 'info', title: r.status === 'sent' ? t('submitted') : ui('savedDevice'), description: skipped ? t('skipped', { count: skipped }) : undefined });
    },
  });
  const save = useSave<boolean>({
    label: t('saveDraft'),
    request: () => ({ ...request, body: toPayload(lines) }),
    onDone: (_, thenSubmit) => { if (thenSubmit) submit.submit(); },
  });
  if (sheet.isPending) return <Skeleton className="h-64 w-full" />;
  if (!sheet.data) return <p role="alert">{errorText(sheet.error)}</p>;
  const editable = canEdit && sheet.data.status === 'draft' && !queued;
  const shift = shifts.data?.find((s) => s.id === sheet.data.shiftId);
  const change = (next: GridLine[]) => { setLines(next); setDirty(true); };
  const set = (i: number, patch: Partial<GridLine>) => change(lines.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const timeInput = (l: GridLine, i: number, field: 'inTime' | 'outTime') => (
    <Input type="time" data-col={field} aria-label={`${t(field === 'inTime' ? 'in' : 'out')} ${l.label}`} value={l[field]} disabled={!editable || isAway(l.exception)} onKeyDown={moveDown} onChange={(e) => set(i, { [field]: e.target.value })} />
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title', { date: sheet.data.workDate })} description={name(shift)} actions={<StatusPill tone={SHEET_TONE[sheet.data.status]}>{status(sheet.data.status)}</StatusPill>} />
      {sheet.data.decisionNote ? <p className="break-words rounded-lg bg-muted p-3 text-sm">{sheet.data.decisionNote}</p> : null}
      {editable ? (
        <>
          <p className="text-sm text-muted-foreground">{t('hint', { start: shift?.start ?? '–', end: shift?.end ?? '–' })}</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label={t('allIn')}><Input type="time" onChange={(e) => change(applyToAll(lines, 'inTime', e.target.value))} /></FormField>
            <FormField label={t('allOut')}><Input type="time" onChange={(e) => change(applyToAll(lines, 'outTime', e.target.value))} /></FormField>
            <FormField label={t('add')}>
              <EmployeePicker value={null} label={t('add')} exclude={new Set(lines.map((l) => l.employeeId))} onChange={(v) => {
                const e = staff.data?.find((s) => s.id === v);
                if (e) change([...lines, { employeeId: e.id, label: `${e.code} ${name(e)}`, exception: '', inTime: '', outTime: '', note: '' }]);
              }} />
            </FormField>
          </div>
        </>
      ) : null}
      <ul className="divide-y rounded-lg border">
        {lines.map((l, i) => (
          <li key={l.employeeId} className="grid grid-cols-2 items-center gap-2 p-3 lg:grid-cols-[minmax(10rem,2fr)_minmax(8rem,1fr)_8rem_8rem_minmax(8rem,2fr)_auto]">
            <span className="col-span-2 break-words font-medium lg:col-span-1">{l.label}</span>
            <span className="col-span-2 lg:col-span-1">
              <OptionalSelect disabled={!editable} value={l.exception} onChange={(v) => set(i, { exception: v as Exception })} label={t('exception')} empty={t('present')}
                options={(['absent', 'leave', 'late', 'overtime'] as const).map((v) => ({ value: v, label: exceptions(v) }))} />
            </span>
            {timeInput(l, i, 'inTime')}
            {timeInput(l, i, 'outTime')}
            <Input className="col-span-2 lg:col-span-1" data-col="note" aria-label={`${ui('note')} ${l.label}`} placeholder={ui('note')} value={l.note} maxLength={500} disabled={!editable} onKeyDown={moveDown} onChange={(e) => set(i, { note: e.target.value })} />
            {editable ? <Button variant="outline" aria-label={t('remove', { name: l.label })} onClick={() => change(lines.filter((_, n) => n !== i))}>×</Button> : null}
          </li>
        ))}
      </ul>
      {editable ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" loading={save.isPending} onClick={() => save.submit(false)}>{t('saveDraft')}</Button>
          <Button size="lg" disabled={!lines.length} loading={save.isPending || submit.isPending} onClick={() => save.submit(true)}>{t('submit')}</Button>
        </div>
      ) : null}
    </div>
  );
}
