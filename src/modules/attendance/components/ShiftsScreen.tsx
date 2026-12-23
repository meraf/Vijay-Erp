'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Checkbox, cleanNames, ConfirmDialog, DateField, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, EmptyState, FormField, Input, PageHeader, Tabs, TabsContent, TabsList, TabsTrigger, TranslatableInput } from '@/components/ui';
import { holidayInput, reasonInput, shiftInput } from '../lib/schema';
import { get, type Holiday, type Reason, type ShiftRow } from './client';
import { useName, useSave, useShifts, useTimes } from './shared';

type Kind = 'shifts' | 'holidays' | 'reasons';
interface Draft {
  kind: Kind; id?: string; names: Record<string, string>; start: string; end: string; breakMinutes: string; graceMinutes: string; active: boolean; date: string; code: string; existing: boolean;
}
const blank = (kind: Kind, today: string): Draft => ({ kind, names: {}, start: '08:00', end: '16:00', breakMinutes: '60', graceMinutes: '', active: true, date: today, code: '', existing: false });
const URLS = { shifts: '/api/attendance/shifts', holidays: '/api/attendance/holidays', reasons: '/api/attendance/reasons' };

function EditDialog({ initial, onClose }: { initial: Draft; onClose: () => void }) {
  const t = useTranslations('shifts');
  const ui = useTranslations('attendance.ui');
  const [d, setD] = useState(initial);
  const [bad, setBad] = useState(false);
  const patch = (p: Partial<Draft>) => setD((old) => ({ ...old, ...p }));
  const save = useSave<unknown>({ label: t(initial.kind), request: (body) => ({ route: URLS[initial.kind], body }), onDone: onClose });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const names = cleanNames(d.names);
    const parsed = d.kind === 'shifts'
      ? shiftInput.safeParse({ id: d.id, names, start: d.start, end: d.end, breakMinutes: Number(d.breakMinutes), graceMinutes: d.graceMinutes === '' ? null : Number(d.graceMinutes), active: d.active })
      : d.kind === 'holidays' ? holidayInput.safeParse({ id: d.id, date: d.date, names }) : reasonInput.safeParse({ code: d.code, names, active: d.active });
    setBad(!parsed.success);
    if (parsed.success) save.submit(parsed.data);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t(d.existing ? 'edit' : 'add')}</DialogTitle></DialogHeader>
        <form onSubmit={submit} noValidate>
          <DialogBody className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
            {d.kind === 'reasons' ? <FormField label={t('code')} hint={t('codeHint')} required><Input value={d.code} disabled={d.existing} onChange={(e) => patch({ code: e.target.value })} /></FormField> : null}
            <FormField label={t('name')} required><TranslatableInput value={d.names} onChange={(n) => patch({ names: n as Record<string, string> })} /></FormField>
            {d.kind === 'holidays' ? <FormField label={t('date')} required><DateField value={d.date} onChange={(x) => patch({ date: x ?? '' })} required /></FormField> : null}
            {d.kind === 'shifts' ? (
              <div className="grid grid-cols-2 gap-3">
                <FormField label={t('start')} required><Input type="time" value={d.start} onChange={(e) => patch({ start: e.target.value })} /></FormField>
                <FormField label={t('end')} required><Input type="time" value={d.end} onChange={(e) => patch({ end: e.target.value })} /></FormField>
                <FormField label={t('breakMinutes')}><Input type="number" inputMode="numeric" min={0} max={480} value={d.breakMinutes} onChange={(e) => patch({ breakMinutes: e.target.value })} /></FormField>
                <FormField label={t('graceMinutes')} hint={t('graceHint')}><Input type="number" inputMode="numeric" min={0} max={180} value={d.graceMinutes} onChange={(e) => patch({ graceMinutes: e.target.value })} /></FormField>
              </div>
            ) : null}
            {d.kind !== 'holidays' ? <Checkbox label={t('active')} checked={d.active} onCheckedChange={(active) => patch({ active })} /> : null}
            {bad ? <p role="alert" className="text-sm font-medium text-danger">{t('invalid')}</p> : null}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{ui('cancel')}</Button>
            <Button type="submit" loading={save.isPending}>{ui('save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ShiftsScreen() {
  const t = useTranslations('shifts');
  const name = useName();
  const times = useTimes();
  const [tab, setTab] = useState<Kind>('shifts');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<Holiday | null>(null);
  const [year, setYear] = useState(Number(times.today.slice(0, 4)));
  const shifts = useShifts();
  const holidays = useQuery({ queryKey: ['attendance', 'holidays', year], queryFn: () => get<Holiday[]>(URLS.holidays, { year }) });
  const reasons = useQuery({ queryKey: ['attendance', 'all-reasons'], queryFn: () => get<Reason[]>(URLS.reasons) });
  const remove = useSave<string>({ label: t('holidays'), request: (id) => ({ route: `${URLS.holidays}/${id}`, method: 'DELETE', body: {} }), onDone: () => setRemoving(null) });
  const row = (key: string, title: string, detail: string, edit: () => void, extra?: () => void) => (
    <li key={key} className="flex flex-wrap items-center justify-between gap-3 p-3">
      <span className="min-w-0 break-words"><span className="block font-semibold">{title}</span><span className="text-sm tabular-nums text-muted-foreground">{detail}</span></span>
      <span className="flex gap-2">
        <Button variant="outline" onClick={edit}>{t('edit')}</Button>
        {extra ? <Button variant="outline" aria-label={t('remove', { name: title })} onClick={extra}>×</Button> : null}
      </span>
    </li>
  );
  const panel = (kind: Kind, items: React.ReactNode[]) => (
    <TabsContent value={kind} className="flex flex-col gap-3">
      <div><Button onClick={() => setDraft(blank(kind, times.today))}>{t('add')}</Button></div>
      {items.length ? <ul className="divide-y rounded-lg border">{items}</ul> : <EmptyState as="h2" title={t('empty')} />}
    </TabsContent>
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      <Tabs value={tab} onValueChange={(v) => setTab(v as Kind)}>
        <TabsList aria-label={t('title')}>{(['shifts', 'holidays', 'reasons'] as const).map((k) => <TabsTrigger key={k} value={k}>{t(k)}</TabsTrigger>)}</TabsList>
        {panel('shifts', (shifts.data ?? []).map((s: ShiftRow) => row(s.id, name(s),
          [`${s.start}–${s.end}`, s.crossesMidnight ? t('nextDay') : '', t(s.active ? 'active' : 'inactive')].filter(Boolean).join(', '),
          () => setDraft({ ...blank('shifts', times.today), id: s.id, names: s.names, start: s.start, end: s.end, breakMinutes: String(s.breakMinutes), graceMinutes: s.graceMinutes === null ? '' : String(s.graceMinutes), active: s.active, existing: true }))))}
        <TabsContent value="holidays" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <FormField label={t('year')}><Input type="number" min={2000} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value) || year)} /></FormField>
            <Button onClick={() => setDraft(blank('holidays', times.today))}>{t('add')}</Button>
          </div>
          {holidays.data?.length ? (
            <ul className="divide-y rounded-lg border">
              {holidays.data.map((h) => row(h.id, name(h), h.date, () => setDraft({ ...blank('holidays', times.today), id: h.id, names: h.names, date: h.date, existing: true }), () => setRemoving(h)))}
            </ul>
          ) : <EmptyState as="h2" title={t('empty')} />}
        </TabsContent>
        {panel('reasons', (reasons.data ?? []).map((r) => row(r.code, name(r), `${r.code}, ${t(r.active ? 'active' : 'inactive')}`,
          () => setDraft({ ...blank('reasons', times.today), code: r.code, names: r.names, active: r.active, existing: true }))))}
      </Tabs>
      {draft ? <EditDialog initial={draft} onClose={() => setDraft(null)} /> : null}
      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title={t('remove', { name: name(removing) })} description={t('removeConfirm')} onConfirm={() => { if (removing) remove.submit(removing.id); }} />
    </div>
  );
}
