'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, cleanNames, DateField, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, FileDropzone, FormField, Select, toast, TranslatableInput } from '@/components/ui';
import { apiFetch } from '@/lib/api/client';
import type { Named } from './client';
import { useAttError, useDepartments, useDesignations, useName, useSave, useShifts, useTimes } from './shared';

interface CsvResult { create: number; update: number; committed: boolean; problems: { row: number; code: string; column: string }[] }

export function CsvImportDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('employees');
  const errorText = useAttError();
  const client = useQueryClient();
  const [csv, setCsv] = useState('');
  const run = useMutation({
    mutationFn: (commit: boolean) => apiFetch<CsvResult>('/api/employees/import', { method: 'POST', body: { csv, commit }, mutationId: true }),
    onSuccess: (r) => {
      if (!r.committed) return;
      toast({ tone: 'success', title: t('imported') });
      void client.invalidateQueries({ queryKey: ['attendance'] });
      onClose();
    },
    onError: (e) => toast({ tone: 'danger', title: errorText(e) }),
  });
  const result = run.data;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('importCsv')}</DialogTitle></DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t('importHint')}</p>
          <FileDropzone accept={['.csv']} maxSizeBytes={500_000} maxFiles={1} onFiles={([f]) => { if (f) void f.text().then((x) => { setCsv(x); run.reset(); }); }} />
          {result ? (
            <div role="status" className="text-sm">
              <p>{t('checkResult', { create: result.create, update: result.update, problems: result.problems.length })}</p>
              <ul className="max-h-40 overflow-y-auto text-danger">
                {result.problems.map((p, i) => <li key={i}>{t('problem', { row: p.row, column: p.column, problem: t(`problems.${p.code}` as never) })}</li>)}
              </ul>
            </div>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" disabled={!csv} loading={run.isPending} onClick={() => run.mutate(false)}>{t('check')}</Button>
          <Button disabled={!result || result.problems.length > 0 || result.create + result.update === 0} loading={run.isPending} onClick={() => run.mutate(true)}>{t('apply')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UnitList({ title, url, items }: { title: string; url: string; items: Named[] }) {
  const t = useTranslations('employees');
  const ui = useTranslations('attendance.ui');
  const name = useName();
  const [editing, setEditing] = useState<Named | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const reset = () => { setEditing(null); setNames({}); };
  const save = useSave<unknown>({ label: title, request: (body) => ({ route: url, body }), onDone: reset });
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-semibold">{title}</h3>
      <ul className="flex flex-wrap gap-2">
        {items.map((u) => <li key={u.id}><Button variant="outline" onClick={() => { setEditing(u); setNames(u.names); }}>{name(u)}</Button></li>)}
      </ul>
      <TranslatableInput value={names} onChange={(n) => setNames(n as Record<string, string>)} />
      <div className="flex gap-2">
        <Button disabled={!names.en?.trim()} loading={save.isPending} onClick={() => save.submit({ id: editing?.id, names: cleanNames(names), active: editing?.active ?? true })}>{editing ? ui('save') : t('addName')}</Button>
        {editing ? <Button variant="outline" onClick={reset}>{ui('cancel')}</Button> : null}
      </div>
    </section>
  );
}

export function GroupsDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('employees');
  const departments = useDepartments();
  const designations = useDesignations();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('groups')}</DialogTitle></DialogHeader>
        <DialogBody className="flex max-h-[70vh] flex-col gap-6 overflow-y-auto">
          <UnitList title={t('departments')} url="/api/employees/departments" items={departments.data ?? []} />
          <UnitList title={t('designations')} url="/api/employees/designations" items={designations.data ?? []} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

export function AssignDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const t = useTranslations('employees');
  const ui = useTranslations('attendance.ui');
  const name = useName();
  const times = useTimes();
  const shifts = useShifts();
  const [shiftId, setShift] = useState('');
  const [from, setFrom] = useState(times.today);
  const [to, setTo] = useState<string | null>(null);
  const save = useSave<unknown>({ label: t('assign', { count: ids.length }), request: (body) => ({ route: '/api/employees/assignments', body }), onDone: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('assign', { count: ids.length })}</DialogTitle></DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <FormField label={t('shift')} required><Select value={shiftId || undefined} onValueChange={setShift} aria-label={t('shift')} options={(shifts.data ?? []).filter((s) => s.active).map((s) => ({ value: s.id, label: name(s) }))} /></FormField>
          <FormField label={ui('from')} required><DateField value={from} onChange={(x) => setFrom(x ?? times.today)} required /></FormField>
          <FormField label={ui('to')}><DateField value={to} onChange={setTo} min={from} /></FormField>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{ui('cancel')}</Button>
          <Button disabled={!shiftId} loading={save.isPending} onClick={() => save.submit({ employeeIds: ids, shiftId, from, to })}>{ui('save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
