'use client';

import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, DateTimeField, FormField, SegmentedControl, Select, Textarea } from '@/components/ui';
import { correctionInput, manualPunchInput } from '../lib/schema';
import { EmployeePicker, useName, useReasons, useSave } from './shared';

/** A manual punch, or (with `correct`) a correction of an existing one. The original row is never changed. */
export function PunchForm({ correct, onDone }: { correct?: { punchId: string; at: string; direction: string }; onDone?: () => void }) {
  const t = useTranslations('attendance.ui');
  const manual = useTranslations('attendance.manual');
  const dir = useTranslations('attendance.direction');
  const required = useTranslations('employees');
  const name = useName();
  const reasons = useReasons();
  const [employeeId, setEmployee] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(correct?.at ?? null);
  const [direction, setDirection] = useState(correct?.direction ?? 'in');
  const [reasonCode, setReason] = useState('');
  const [note, setNote] = useState('');
  const [bad, setBad] = useState<ReadonlySet<string>>(new Set());
  const save = useSave<Record<string, unknown>>({
    label: manual('title'),
    request: (body) => ({ route: correct ? '/api/attendance/punches/correct' : '/api/attendance/punches', body }),
    onDone: () => { setAt(null); setNote(''); setEmployee(null); onDone?.(); },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const fields = { at, direction, reasonCode, note };
    const body = correct ? { punchId: correct.punchId, ...fields } : { employeeId, ...fields };
    const parsed = (correct ? correctionInput : manualPunchInput).safeParse(body);
    setBad(new Set(parsed.success ? [] : parsed.error.issues.map((i) => String(i.path[0]))));
    if (parsed.success) save.submit(parsed.data);
  };
  const error = (field: string) => (bad.has(field) ? 'employees.invalidField' : null);
  return (
    <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-4">
      {correct ? null : <FormField label={t('employee')} required error={error('employeeId')}><EmployeePicker value={employeeId} onChange={setEmployee} /></FormField>}
      <FormField label={t('time')} required error={error('at')}><DateTimeField value={at} onChange={setAt} max="now" showNow required /></FormField>
      <FormField label={t('direction')}>
        <SegmentedControl value={direction} onValueChange={setDirection} aria-label={t('direction')} options={(['in', 'out', 'auto'] as const).map((v) => ({ value: v, label: dir(v) }))} />
      </FormField>
      <FormField label={t('reason')} required error={error('reasonCode')}>
        <Select value={reasonCode || undefined} onValueChange={setReason} placeholder={t('pickReason')} aria-label={t('reason')} options={(reasons.data ?? []).map((r) => ({ value: r.code, label: name(r) }))} />
      </FormField>
      <FormField label={t('note')} required error={error('note')}><Textarea value={note} maxLength={500} rows={3} onChange={(e) => setNote(e.target.value)} /></FormField>
      {save.errorText ? <p role="alert" className="text-sm font-medium text-danger">{save.errorText}</p> : null}
      {bad.size ? <p role="alert" className="sr-only">{required('invalidField')}</p> : null}
      <Button type="submit" size="lg" loading={save.isPending}>{correct ? t('save') : manual('submit')}</Button>
    </form>
  );
}
